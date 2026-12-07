package model

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func TestReferralDatabaseMatrix(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector = sqlite.Open(filepath.Join(t.TempDir(), "referral.db") + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
			kind := common.DatabaseTypeSQLite
			if dialect == "mysql" {
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				driver = mysqlMigrationDialector{mysql.Dialector{Config: &mysql.Config{DSN: dsn}}}
				kind = common.DatabaseTypeMySQL
			}
			if dialect == "postgres" {
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				driver = postgresMigrationDialector{postgres.Dialector{Config: &postgres.Config{DSN: dsn, PreferSimpleProtocol: true}}}
				kind = common.DatabaseTypePostgreSQL
			}
			db, err := gorm.Open(driver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "referral_matrix_"}})
			require.NoError(t, err)
			var engineVersion string
			versionQuery := "SELECT version()"
			if dialect == "sqlite" {
				versionQuery = "SELECT sqlite_version()"
			}
			require.NoError(t, db.Raw(versionQuery).Scan(&engineVersion).Error)
			t.Logf("database version: %s", engineVersion)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(4)
			previous, previousLog, previousKind := DB, LOG_DB, common.MainDatabaseType()
			DB, LOG_DB = db, db
			common.SetMainDatabaseType(kind)
			initCol()
			t.Cleanup(func() {
				DB, LOG_DB = previous, previousLog
				common.SetMainDatabaseType(previousKind)
				initCol()
				assert.NoError(t, sqlDB.Close())
			})
			require.NoError(t, db.Migrator().DropTable(&ReferralCacheDelta{}, &ReferralEntry{}, &ReferralRules{}, &User{}, &Redemption{}, &TopUp{}, &Log{}))
			require.NoError(t, db.AutoMigrate(&User{}, &Redemption{}, &TopUp{}, &Log{}))
			// Existing account and balances survive installing/restarting the module.
			inviter := User{Username: "referral-parent", AffCode: "parent", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 100, AffQuota: 7, AffHistoryQuota: 7, AuthVersion: 1}
			require.NoError(t, db.Create(&inviter).Error)
			invitee := User{Username: "referral-child", AffCode: "child", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, InviterId: inviter.Id, AuthVersion: 1}
			require.NoError(t, db.Create(&invitee).Error)
			require.NoError(t, ensureUserQuotaColumns(db, kind))
			// The released wallet has no referral-version column. Exercise the real
			// additive upgrade, not just re-running AutoMigrate on the new schema.
			require.NoError(t, db.Migrator().DropColumn(&User{}, "referral_version"))
			for range 2 {
				require.NoError(t, MigrateReferral(db))
				require.NoError(t, db.AutoMigrate(&User{}))
				require.NoError(t, ensureUserQuotaColumns(db, kind))
			}
			require.NoError(t, db.First(&inviter, inviter.Id).Error)
			assert.Equal(t, 7, inviter.AffQuota)
			rules, err := GetReferralRules()
			require.NoError(t, err)
			assert.Zero(t, rules.RateBPS)
			assert.False(t, rules.AdminEnabled)
			assert.False(t, rules.RedemptionEnabled)
			assert.False(t, rules.OnlineEnabled)
			assert.False(t, rules.Enabled, "a fresh singleton must leave referrals globally disabled")
			t.Run("legacy independent rates migrate once without changing ledger", func(t *testing.T) {
				legacy := ReferralEntry{SourceType: "legacy", SourceID: "old-rule-snapshot", InviteeID: invitee.Id, InviterID: inviter.Id, RateBPS: 700, RewardQuota: 7, RuleVersion: 9}
				require.NoError(t, db.Create(&legacy).Error)
				for _, tc := range []struct {
					name                                    string
					admin, redemption, online, refund, want int
					review                                  bool
				}{
					{"same nonzero rates", 500, 0, 500, 500, 500, false},
					{"different rates require review", 500, 1000, 0, 0, 0, true},
				} {
					t.Run(tc.name, func(t *testing.T) {
						require.NoError(t, db.Model(&ReferralRules{}).Where("id = ?", 1).Updates(map[string]any{"admin_bps": tc.admin, "redemption_bps": tc.redemption, "online_bps": tc.online, "refund_bps": tc.refund, "version": 41}).Error)
						for _, column := range []string{"rate_bps", "admin_enabled", "redemption_enabled", "online_enabled", "enabled", "needs_review", "format_version"} {
							require.NoError(t, db.Migrator().DropColumn(&ReferralRules{}, column))
						}
						for range 2 {
							require.NoError(t, MigrateReferral(db))
						}
						migrated, err := GetReferralRules()
						require.NoError(t, err)
						assert.Equal(t, tc.want, migrated.RateBPS)
						assert.Equal(t, tc.review, migrated.NeedsReview)
						assert.Equal(t, tc.admin > 0, migrated.AdminEnabled)
						assert.Equal(t, tc.redemption > 0, migrated.RedemptionEnabled)
						assert.Equal(t, tc.online > 0, migrated.OnlineEnabled)
						assert.Equal(t, tc.admin > 0 || tc.redemption > 0 || tc.online > 0, migrated.Enabled)
						assert.EqualValues(t, 42, migrated.Version)
						migrated.RateBPS = 300
						saved, err := UpdateReferralRules(*migrated)
						require.NoError(t, err)
						require.NoError(t, MigrateReferral(db))
						actual, err := GetReferralRules()
						require.NoError(t, err)
						assert.Equal(t, saved, actual)
						assert.False(t, actual.NeedsReview)
					})
				}
				var preserved ReferralEntry
				require.NoError(t, db.First(&preserved, legacy.ID).Error)
				assert.Equal(t, legacy, preserved)
				var err error
				rules, err = GetReferralRules()
				require.NoError(t, err)
			})
			t.Run("format 2 adds global enabled from source choices once", func(t *testing.T) {
				rules, err = GetReferralRules()
				require.NoError(t, err)
				require.NoError(t, db.Model(&ReferralRules{}).Where("id = ?", 1).Updates(map[string]any{
					"format_version": 2, "admin_enabled": false, "redemption_enabled": true, "online_enabled": false, "version": rules.Version,
				}).Error)
				require.NoError(t, db.Migrator().DropColumn(&ReferralRules{}, "enabled"))
				for range 2 {
					require.NoError(t, MigrateReferral(db))
				}
				migrated, err := GetReferralRules()
				require.NoError(t, err)
				assert.True(t, migrated.Enabled)
				assert.False(t, migrated.AdminEnabled)
				assert.True(t, migrated.RedemptionEnabled)
				assert.False(t, migrated.OnlineEnabled)
				assert.Equal(t, rules.Version+1, migrated.Version, "the migration bumps the version once")
				rules = migrated
			})
			rules.RateBPS = 500
			rules.Enabled = true
			rules.AdminEnabled, rules.RedemptionEnabled, rules.OnlineEnabled = true, true, true
			_, err = UpdateReferralRules(*rules)
			require.NoError(t, err)
			_, err = UpdateReferralRules(*rules)
			require.Error(t, err, "stale version must not overwrite rules")

			t.Run("global disable preserves source settings and consumes all source identities", func(t *testing.T) {
				current, err := GetReferralRules()
				require.NoError(t, err)
				current.Enabled = false
				current.AdminEnabled, current.RedemptionEnabled, current.OnlineEnabled = true, true, true
				current.RateBPS = 500
				saved, err := UpdateReferralRules(*current)
				require.NoError(t, err)
				require.NoError(t, MigrateReferral(db))
				actual, err := GetReferralRules()
				require.NoError(t, err)
				assert.False(t, actual.Enabled, "format-3 false must survive repeat migration")
				assert.True(t, actual.AdminEnabled)
				assert.True(t, actual.RedemptionEnabled)
				assert.True(t, actual.OnlineEnabled)
				assert.Equal(t, 500, actual.RateBPS)
				assert.Equal(t, saved.Version, actual.Version)

				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "master-disabled-admin", false)
				require.NoError(t, err)
				code := Redemption{Key: "000000000000000000000000000000d1", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				_, err = Redeem(code.Key, invitee.Id)
				require.NoError(t, err)
				order := TopUp{UserId: invitee.Id, TradeNo: "referral-master-disabled", Amount: 1, Money: 1, PaymentProvider: PaymentProviderEpay, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&order).Error)
				require.NoError(t, ManualCompleteTopUp(order.TradeNo, ""))

				var adjustment ReferralEntry
				require.NoError(t, db.Where("source_type = ? AND source_id = ?", "adjustment", "99:master-disabled-admin").First(&adjustment).Error)
				for _, source := range []struct{ kind, id string }{
					{"admin_adjustment", fmt.Sprint(adjustment.ID)},
					{"redemption", fmt.Sprint(code.Id)},
					{"online_topup", fmt.Sprint(order.Id)},
				} {
					var entry ReferralEntry
					require.NoError(t, db.Where("source_type = ? AND source_id = ?", source.kind, source.id).First(&entry).Error)
					assert.Equal(t, "skipped", entry.Status)
					assert.Zero(t, entry.RewardQuota)
				}
				var parent User
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				assert.Equal(t, 7, parent.AffQuota, "disabled referrals must award nothing")

				current, err = GetReferralRules()
				require.NoError(t, err)
				current.Enabled = true
				_, err = UpdateReferralRules(*current)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "master-disabled-admin", false)
				require.NoError(t, err)
				_, err = Redeem(code.Key, invitee.Id)
				require.Error(t, err, "redeemed source cannot be replayed to backfill")
				require.NoError(t, ManualCompleteTopUp(order.TradeNo, ""))
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				assert.Equal(t, 7, parent.AffQuota, "re-enabling must not backfill skipped sources")
			})

			t.Run("three sources and retries", func(t *testing.T) {
				_, err := AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "admin-add-001", false)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "admin-add-001", false)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 2000, "admin-add-001", false)
				require.Error(t, err)
				code := Redemption{Key: "000000000000000000000000000000ab", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				_, err = Redeem(code.Key, invitee.Id)
				require.NoError(t, err)
				_, err = Redeem(code.Key, invitee.Id)
				require.Error(t, err)
				order := TopUp{UserId: invitee.Id, TradeNo: "referral-order-001", Amount: 1, Money: 1, PaymentProvider: PaymentProviderEpay, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&order).Error)
				_, err = RechargeEpay(order.TradeNo, "", "")
				require.NoError(t, err)
				require.NoError(t, ManualCompleteTopUp(order.TradeNo, ""))
				var fresh User
				require.NoError(t, db.First(&fresh, inviter.Id).Error)
				expectedOnline, err := referralQuota(common.QuotaFromFloat(common.QuotaPerUnit), 500)
				require.NoError(t, err)
				assert.Equal(t, 7+50+50+expectedOnline, fresh.AffQuota)
				assert.Equal(t, 100, fresh.Quota, "awarding must not credit the main wallet")
				var count int64
				require.NoError(t, db.Model(&ReferralEntry{}).Where("status = ?", "credited").Count(&count).Error)
				assert.EqualValues(t, 3, count)
			})
			t.Run("source switches are independent and share one rate", func(t *testing.T) {
				var parent User
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				baseline := parent.AffQuota
				current, err := GetReferralRules()
				require.NoError(t, err)
				current.RateBPS = 500
				current.AdminEnabled, current.RedemptionEnabled, current.OnlineEnabled = false, true, false
				_, err = UpdateReferralRules(*current)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "switch-admin-off", false)
				require.NoError(t, err)
				code := Redemption{Key: "000000000000000000000000000000e1", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				_, err = Redeem(code.Key, invitee.Id)
				require.NoError(t, err)
				order := TopUp{UserId: invitee.Id, TradeNo: "referral-online-off", Amount: 1, Money: 1, PaymentProvider: PaymentProviderEpay, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&order).Error)
				_, err = RechargeEpay(order.TradeNo, "", "")
				require.NoError(t, err)
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				assert.Equal(t, 50, parent.AffQuota-baseline, "only redemption is enabled")
				current, err = GetReferralRules()
				require.NoError(t, err)
				current.AdminEnabled, current.RedemptionEnabled, current.OnlineEnabled = true, false, true
				_, err = UpdateReferralRules(*current)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "switch-admin-on", false)
				require.NoError(t, err)
				code = Redemption{Key: "000000000000000000000000000000e2", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				_, err = Redeem(code.Key, invitee.Id)
				require.NoError(t, err)
				order = TopUp{UserId: invitee.Id, TradeNo: "referral-online-on", Amount: 1, Money: 1, PaymentProvider: PaymentProviderEpay, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&order).Error)
				_, err = RechargeEpay(order.TradeNo, "", "")
				require.NoError(t, err)
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				expectedOnline, err := referralQuota(common.QuotaFromFloat(common.QuotaPerUnit), 500)
				require.NoError(t, err)
				assert.Equal(t, 100+expectedOnline, parent.AffQuota-baseline)
			})
			t.Run("all online settlement providers deduplicate rewards", func(t *testing.T) {
				cases := []struct {
					name, provider string
					amount         int64
					settle         func(string) error
				}{
					{"stripe", PaymentProviderStripe, 1, func(id string) error { return Recharge(id, "", "") }},
					{"creem", PaymentProviderCreem, 1000, func(id string) error { return RechargeCreem(id, "", "", "") }},
					{"waffo", PaymentProviderWaffo, 1, func(id string) error { return RechargeWaffo(id, "") }},
					{"pancake", PaymentProviderWaffoPancake, 1, RechargeWaffoPancake},
					{"manual", PaymentProviderEpay, 1, func(id string) error { return ManualCompleteTopUp(id, "") }},
				}
				for _, tc := range cases {
					order := TopUp{UserId: invitee.Id, TradeNo: "referral-provider-" + tc.name, Amount: tc.amount, Money: 1, PaymentProvider: tc.provider, Status: common.TopUpStatusPending}
					require.NoError(t, db.Create(&order).Error)
					require.NoError(t, tc.settle(order.TradeNo))
					// Some providers report duplicate success as an error, others as success.
					// Both must leave the original committed source identity untouched.
					_ = tc.settle(order.TradeNo)
					require.NoError(t, ManualCompleteTopUp(order.TradeNo, ""))
					var entries []ReferralEntry
					require.NoError(t, db.Where("source_type = ? AND source_id = ?", "online_topup", fmt.Sprint(order.Id)).Find(&entries).Error)
					require.Len(t, entries, 1)
					assert.Positive(t, entries[0].RewardQuota)
				}
			})
			t.Run("excluded sources and exact small transfer", func(t *testing.T) {
				var before User
				require.NoError(t, db.First(&before, inviter.Id).Error)
				_, err := AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 1, "excluded-subtract-default", false)
				require.NoError(t, err)
				_, err = AdjustUserQuota(invitee.Id, common.RoleRootUser, "override", 500)
				require.NoError(t, err)
				entry, err := TransferReferralQuota(inviter.Id, 1, false, "small-transfer-001")
				require.NoError(t, err)
				assert.Equal(t, 1, entry.MainQuotaDelta)
				same, err := TransferReferralQuota(inviter.Id, 1, false, "small-transfer-001")
				require.NoError(t, err)
				assert.Equal(t, entry.ID, same.ID)
				_, err = TransferReferralQuota(inviter.Id, 2, false, "small-transfer-001")
				require.Error(t, err)
				var after User
				require.NoError(t, db.First(&after, inviter.Id).Error)
				assert.Equal(t, before.AffQuota-1, after.AffQuota)
				assert.Equal(t, before.Quota+1, after.Quota)
				assert.Equal(t, before.AffHistoryQuota, after.AffHistoryQuota)
			})
			t.Run("admin deduction opt-in is idempotent and uses main wallet after rewards", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": 1, "aff_quota": 3, "aff_history": 99}).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				_, err := AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 200, "deduction-default-false", false)
				require.NoError(t, err)
				var parent User
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				assert.Equal(t, 3, parent.AffQuota)
				assert.Equal(t, 1, parent.Quota)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 200, "deduction-clawback-one", true)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 200, "deduction-clawback-one", true)
				require.NoError(t, err)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 200, "deduction-clawback-one", false)
				require.Error(t, err, "idempotency identity includes the clawback choice")
				require.NoError(t, db.First(&parent, inviter.Id).Error)
				assert.Zero(t, parent.AffQuota, "the first three units come from aff_quota")
				assert.Equal(t, -6, parent.Quota, "the remaining seven units may make quota negative")
				assert.Equal(t, 99, parent.AffHistoryQuota, "deduction does not reduce historical rewards")
				var entries []ReferralEntry
				require.NoError(t, db.Where("source_type = ?", "admin_deduction").Find(&entries).Error)
				require.Len(t, entries, 1)
				assert.Equal(t, -3, entries[0].RewardQuota)
				assert.Equal(t, -7, entries[0].MainQuotaDelta)
			})
			t.Run("optional deduction validates permissions and rolls back atomically", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"role": common.RoleRootUser, "quota": 0, "aff_quota": 5}).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 100).Error)
				_, err := AdjustUserQuotaWithRequest(invitee.Id, 98, common.RoleAdminUser, "subtract", 20, "unselected-parent-admin", false)
				require.NoError(t, err, "unchecked deductions do not require managing the inviter")
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 98, common.RoleAdminUser, "subtract", 20, "selected-parent-admin", true)
				require.ErrorIs(t, err, ErrUserQuotaPermission)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 20, "invalid-add-clawback", true)
				require.ErrorIs(t, err, ErrInvalidUserQuotaAdjustment)
				var child User
				require.NoError(t, db.First(&child, invitee.Id).Error)
				assert.Equal(t, 80, child.Quota)
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"role": common.RoleCommonUser, "quota": -common.MaxWalletQuota, "aff_quota": 0}).Error)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "subtract", 200, "selected-parent-floor", true)
				require.ErrorIs(t, err, ErrWalletQuotaLimitExceeded)
				require.NoError(t, db.First(&child, invitee.Id).Error)
				assert.Equal(t, 80, child.Quota)
				var count int64
				require.NoError(t, db.Model(&ReferralEntry{}).Where("source_type = ? AND source_id = ?", "adjustment", "99:selected-parent-floor").Count(&count).Error)
				assert.Zero(t, count)
			})
			t.Run("refund example negative main and replay", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 30_000_000).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": 0, "aff_quota": 500_000}).Error)
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, true)
				require.NoError(t, err)
				assert.Equal(t, 500_000, preview.RewardDeduction)
				assert.Equal(t, 1_000_000, preview.MainDeduction)
				entry, err := RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "refund-example-001", preview.Fingerprint, preview.ExpiresAt, true)
				require.NoError(t, err)
				same, err := RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "refund-example-001", preview.Fingerprint, preview.ExpiresAt, true)
				require.NoError(t, err)
				assert.Equal(t, entry.ID, same.ID)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				assert.Equal(t, -1_000_000, inviter.Quota)
				assert.Zero(t, inviter.AffQuota)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				assert.Zero(t, invitee.Quota)
				assert.Equal(t, common.UserStatusEnabled, invitee.Status)
				_, err = PreviewReferralRefund(invitee.Id, common.RoleRootUser, false)
				require.Error(t, err)
			})
			t.Run("stale preview permission and expired preview", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				_, err := PreviewReferralRefund(invitee.Id, common.RoleCommonUser, false)
				require.ErrorIs(t, err, ErrUserQuotaPermission)
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, false)
				require.NoError(t, err)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 900).Error)
				_, err = RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "stale-refund-001", preview.Fingerprint, preview.ExpiresAt, false)
				require.Error(t, err)
				_, err = RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "expired-refund-001", preview.Fingerprint, common.GetTimestamp()-1, false)
				require.Error(t, err)
				var fresh User
				require.NoError(t, db.First(&fresh, invitee.Id).Error)
				assert.Equal(t, 900, fresh.Quota)
			})
			t.Run("failed credit rolls back both wallets", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", common.MaxWalletQuota).Error)
				var before User
				require.NoError(t, db.First(&before, inviter.Id).Error)
				code := Redemption{Key: "000000000000000000000000000000cd", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				_, err := Redeem(code.Key, invitee.Id)
				require.Error(t, err)
				require.NoError(t, db.First(&code, code.Id).Error)
				assert.Equal(t, common.RedemptionCodeStatusEnabled, code.Status)
				var after User
				require.NoError(t, db.First(&after, inviter.Id).Error)
				assert.Equal(t, before.AffQuota, after.AffQuota)
			})
			t.Run("concurrent all transfer cannot overdraw", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": 0, "aff_quota": 17}).Error)
				var wg sync.WaitGroup
				results := make(chan error, 2)
				for i := range 2 {
					wg.Go(func() {
						_, err := TransferReferralQuota(inviter.Id, 0, true, fmt.Sprintf("all-transfer-%d", i))
						results <- err
					})
				}
				wg.Wait()
				close(results)
				successes := 0
				for err := range results {
					if err == nil {
						successes++
					}
				}
				assert.Equal(t, 1, successes)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				assert.Zero(t, inviter.AffQuota)
				assert.Equal(t, 17, inviter.Quota)
			})
			t.Run("refund racing a transfer never changes total entitlement twice", func(t *testing.T) {
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": 0, "aff_quota": 200}).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, true)
				require.NoError(t, err)
				var wg sync.WaitGroup
				var refundError, transferError error
				wg.Go(func() {
					_, refundError = RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "refund-vs-transfer", preview.Fingerprint, preview.ExpiresAt, true)
				})
				wg.Go(func() { _, transferError = TransferReferralQuota(inviter.Id, 0, true, "transfer-vs-refund") })
				wg.Wait()
				require.NoError(t, transferError)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				if refundError == nil {
					assert.Equal(t, 150, inviter.Quota+inviter.AffQuota)
					assert.Zero(t, invitee.Quota)
				} else {
					assert.Equal(t, 200, inviter.Quota+inviter.AffQuota)
					assert.Equal(t, 1000, invitee.Quota)
				}
				assert.GreaterOrEqual(t, inviter.AffQuota, 0)
			})
			t.Run("cache retries preserve reservations and hydration", func(t *testing.T) {
				server := useUserCacheMiniRedis(t)
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": 123, "aff_quota": 20}).Error)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				require.NoError(t, populateUserCache(inviter))
				require.NoError(t, cacheIncrUserQuota(inviter.Id, -9))
				entry, err := TransferReferralQuota(inviter.Id, 5, false, "cache-transfer-one")
				require.NoError(t, err)
				cached, err := cacheGetUserBase(inviter.Id)
				require.NoError(t, err)
				assert.Equal(t, 119, cached.Quota)
				// Lost acknowledgement: DB outbox still appears pending, but Redis has applied it.
				require.NoError(t, db.Model(&ReferralCacheDelta{}).Where("user_id = ?", inviter.Id).UpdateColumn("applied", false).Error)
				require.NoError(t, SyncReferralQuotaCache())
				cached, err = cacheGetUserBase(inviter.Id)
				require.NoError(t, err)
				assert.Equal(t, 119, cached.Quota)
				stale := inviter
				server.SetError("ERR simulated outage")
				_, err = TransferReferralQuota(inviter.Id, 5, false, "cache-transfer-two")
				require.NoError(t, err)
				var pending int64
				require.NoError(t, db.Model(&ReferralCacheDelta{}).Where("applied = ?", false).Count(&pending).Error)
				assert.Positive(t, pending)
				server.SetError("")
				// A restarted cache reads the committed DB balance, including the second transfer.
				require.NoError(t, common.RDB.Del(context.Background(), getUserCacheKey(inviter.Id)).Err())
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				require.NoError(t, populateUserCache(inviter))
				require.NoError(t, SyncReferralQuotaCache())
				cached, err = cacheGetUserBase(inviter.Id)
				require.NoError(t, err)
				assert.Equal(t, 133, cached.Quota)
				// Delayed cache hydration from before the commit cannot replace current state.
				require.ErrorIs(t, populateUserCache(stale), ErrUserAuthCachePending)
				again, err := TransferReferralQuota(inviter.Id, 5, false, "cache-transfer-one")
				require.NoError(t, err)
				assert.Equal(t, entry.ID, again.ID)
				stale.DisplayName = "profile after transfer"
				require.NoError(t, stale.Update(false))
				_, err = TransferReferralQuota(inviter.Id, 1, false, "after-profile-transfer")
				require.NoError(t, err)
				cached, err = cacheGetUserBase(inviter.Id)
				require.NoError(t, err)
				assert.Equal(t, 134, cached.Quota)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				require.NoError(t, populateUserCache(invitee))
				require.NoError(t, cacheIncrUserQuota(invitee.Id, -100))
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, true)
				require.NoError(t, err)
				_, err = RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "cache-refund-one", preview.Fingerprint, preview.ExpiresAt, true)
				require.NoError(t, err)
				childCache, err := cacheGetUserBase(invitee.Id)
				require.NoError(t, err)
				assert.Equal(t, -100, childCache.Quota, "refund must preserve already reserved calls")
				cached, err = cacheGetUserBase(inviter.Id)
				require.NoError(t, err)
				assert.Equal(t, 134-preview.MainDeduction, cached.Quota)

			})
			t.Run("concurrent redemption callbacks and refunds preserve totals", func(t *testing.T) {
				current, err := GetReferralRules()
				require.NoError(t, err)
				current.RedemptionEnabled = true
				_, err = UpdateReferralRules(*current)
				require.NoError(t, err)
				require.NoError(t, db.Model(&User{}).Where("id IN ?", []int{inviter.Id, invitee.Id}).Updates(map[string]any{"quota": 0, "aff_quota": 0}).Error)
				code := Redemption{Key: "000000000000000000000000000000ef", Quota: 1000, Status: common.RedemptionCodeStatusEnabled}
				require.NoError(t, db.Create(&code).Error)
				var wg sync.WaitGroup
				errors := make(chan error, 2)
				for range 2 {
					wg.Go(func() { _, err := Redeem(code.Key, invitee.Id); errors <- err })
				}
				wg.Wait()
				close(errors)
				successes := 0
				for err := range errors {
					if err == nil {
						successes++
					}
				}
				assert.Equal(t, 1, successes)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				assert.Equal(t, 50, inviter.AffQuota)
				order := TopUp{UserId: invitee.Id, TradeNo: "referral-concurrent-callback", Amount: 1, Money: 1, PaymentProvider: PaymentProviderEpay, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&order).Error)
				for range 2 {
					wg.Go(func() { _, _ = RechargeEpay(order.TradeNo, "", "") })
				}
				wg.Wait()
				var count int64
				require.NoError(t, db.Model(&ReferralEntry{}).Where("source_type = ? AND source_id = ?", "online_topup", fmt.Sprint(order.Id)).Count(&count).Error)
				assert.EqualValues(t, 1, count)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, true)
				require.NoError(t, err)
				// Both calls have the same business identity, so both may succeed but
				// there is exactly one clearing and one clawback.
				results := make(chan error, 2)
				for range 2 {
					wg.Go(func() {
						_, err := RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "parallel-refund-001", preview.Fingerprint, preview.ExpiresAt, true)
						results <- err
					})
				}
				wg.Wait()
				close(results)
				completed := 0
				for err := range results {
					if err == nil {
						completed++
					}
				}
				assert.Positive(t, completed)
				require.NoError(t, db.Model(&ReferralEntry{}).Where("source_type = ? AND source_id = ?", "refund", "99:parallel-refund-001").Count(&count).Error)
				assert.EqualValues(t, 1, count)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				assert.Zero(t, invitee.Quota)
			})
			t.Run("wallet ceilings signed floor and fractional rewards", func(t *testing.T) {
				full, err := referralQuota(common.MaxWalletQuota, 10000)
				require.NoError(t, err)
				assert.Equal(t, common.MaxWalletQuota, full)
				small, err := referralQuota(199, 400)
				require.NoError(t, err)
				assert.Equal(t, 7, small)
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": common.MaxWalletQuota, "aff_quota": 1}).Error)
				_, err = TransferReferralQuota(inviter.Id, 1, false, "transfer-wallet-limit")
				require.ErrorIs(t, err, ErrWalletQuotaLimitExceeded)
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				assert.Equal(t, 1, inviter.AffQuota)
				assert.Equal(t, common.MaxWalletQuota, inviter.Quota)
				history := inviter.AffHistoryQuota
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).UpdateColumn("aff_history", common.MaxWalletQuota).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 0).Error)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "reward-wallet-limit", false)
				require.ErrorIs(t, err, ErrWalletQuotaLimitExceeded)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				assert.Zero(t, invitee.Quota)
				require.NoError(t, db.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"quota": -common.MaxWalletQuota, "aff_quota": 0, "aff_history": history}).Error)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 1000).Error)
				_, err = PreviewReferralRefund(invitee.Id, common.RoleRootUser, true)
				require.ErrorIs(t, err, ErrWalletQuotaLimitExceeded)
				require.NoError(t, db.First(&invitee, invitee.Id).Error)
				assert.Equal(t, 1000, invitee.Quota)
			})
			t.Run("rule snapshots zero rates and no inviter", func(t *testing.T) {
				current, err := GetReferralRules()
				require.NoError(t, err)
				current.RateBPS = 0
				_, err = UpdateReferralRules(*current)
				require.NoError(t, err)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("quota", 0).Error)
				_, err = AdjustUserQuotaWithRequest(invitee.Id, 99, common.RoleRootUser, "add", 1000, "zero-rate-001", false)
				require.NoError(t, err)
				var skipped ReferralEntry
				require.NoError(t, db.Where("source_type = ? AND status = ?", "admin_adjustment", "skipped").First(&skipped).Error)
				assert.Zero(t, skipped.RewardQuota)
				var original ReferralEntry
				require.NoError(t, db.Where("source_type = ? AND status = ?", "admin_adjustment", "credited").First(&original).Error)
				assert.Equal(t, 500, original.RateBPS)
				require.NoError(t, db.Model(&User{}).Where("id = ?", invitee.Id).UpdateColumn("inviter_id", 0).Error)
				preview, err := PreviewReferralRefund(invitee.Id, common.RoleRootUser, false)
				require.NoError(t, err)
				assert.Zero(t, preview.InviterID)
				result, err := RefundReferralBalance(invitee.Id, 99, common.RoleRootUser, "no-inviter-refund", preview.Fingerprint, preview.ExpiresAt, false)
				require.NoError(t, err)
				assert.Equal(t, "refunded_without_clawback", result.Status)
			})
		})
	}
}
