package model

import (
	"crypto/sha256"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Rates are basis points, not display-currency amounts. The singleton also
// serializes referral wallet transactions across processes and SQL dialects.
type ReferralRules struct {
	ID                int  `json:"-" gorm:"primaryKey"`
	Enabled           bool `json:"enabled"`
	RateBPS           int  `json:"rate_bps"`
	AdminEnabled      bool `json:"admin_enabled"`
	RedemptionEnabled bool `json:"redemption_enabled"`
	OnlineEnabled     bool `json:"online_enabled"`
	NeedsReview       bool `json:"needs_review"`
	FormatVersion     int  `json:"-"`
	// Retain legacy columns for upgrading independently configured rates.
	AdminBPS      int   `json:"-"`
	RedemptionBPS int   `json:"-"`
	OnlineBPS     int   `json:"-"`
	RefundBPS     int   `json:"-"`
	Version       int64 `json:"version"`
}

// ReferralEntry is a permanent primary-database ledger, independent of logs.
// Even skipped rewards consume the source identity, preventing later backfill.
type ReferralEntry struct {
	ID              int    `json:"id" gorm:"primaryKey"`
	SourceType      string `json:"source_type" gorm:"size:32;uniqueIndex:ux_referral_source"`
	SourceID        string `json:"source_id" gorm:"size:128;uniqueIndex:ux_referral_source"`
	RequestHash     string `json:"-" gorm:"size:64"`
	InviteeID       int    `json:"invitee_id" gorm:"index"`
	InviterID       int    `json:"inviter_id" gorm:"index"`
	OperatorID      int    `json:"operator_id"`
	ClawbackRewards bool   `json:"clawback_rewards"`
	CreditedQuota   int    `json:"credited_quota" gorm:"type:bigint"`
	RateBPS         int    `json:"rate_bps"`
	RewardQuota     int    `json:"reward_quota" gorm:"type:bigint"`
	MainQuotaDelta  int    `json:"main_quota_delta" gorm:"type:bigint"`
	BeforeQuota     int    `json:"before_quota" gorm:"type:bigint"`
	AfterQuota      int    `json:"after_quota" gorm:"type:bigint"`
	RuleVersion     int64  `json:"rule_version"`
	Status          string `json:"status" gorm:"size:32"`
	CreatedAt       int64  `json:"created_at" gorm:"autoCreateTime"`
}

func MigrateReferral(db *gorm.DB) error {
	if err := db.AutoMigrate(&ReferralRules{}, &ReferralEntry{}, &ReferralCacheDelta{}); err != nil {
		return err
	}
	if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&ReferralRules{ID: 1, Version: 1, FormatVersion: 3}).Error; err != nil {
		return err
	}
	return db.Transaction(func(tx *gorm.DB) error {
		rules, err := lockReferralRules(tx)
		if err != nil || rules.FormatVersion >= 3 {
			return err
		}
		if rules.FormatVersion < 2 {
			rate, conflict := 0, false
			for _, previous := range []int{rules.AdminBPS, rules.RedemptionBPS, rules.OnlineBPS, rules.RefundBPS} {
				if previous == 0 {
					continue
				}
				if previous < 0 || previous > 10000 || (rate != 0 && rate != previous) {
					conflict = true
				}
				rate = previous
			}
			if conflict {
				rate = 0
			}
			rules.RateBPS, rules.NeedsReview = rate, conflict
			rules.AdminEnabled, rules.RedemptionEnabled, rules.OnlineEnabled = rules.AdminBPS > 0, rules.RedemptionBPS > 0, rules.OnlineBPS > 0
		}
		return tx.Model(rules).Updates(map[string]any{"enabled": rules.AdminEnabled || rules.RedemptionEnabled || rules.OnlineEnabled, "rate_bps": rules.RateBPS, "admin_enabled": rules.AdminEnabled, "redemption_enabled": rules.RedemptionEnabled, "online_enabled": rules.OnlineEnabled, "needs_review": rules.NeedsReview, "format_version": 3, "version": rules.Version + 1}).Error
	})
}

func GetReferralRules() (*ReferralRules, error) {
	var rules ReferralRules
	err := DB.First(&rules, 1).Error
	return &rules, err
}

func UpdateReferralRules(rules ReferralRules) (*ReferralRules, error) {
	if rules.RateBPS < 0 || rules.RateBPS > 10000 {
		return nil, common.NewMessage("Referral percentages must be between 0 and 100")
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		current, err := lockReferralRules(tx)
		if err != nil {
			return err
		}
		if rules.Version != current.Version {
			return common.NewMessage("Referral rules changed; reload and try again")
		}
		rules.ID, rules.Version = 1, current.Version+1
		rules.FormatVersion, rules.NeedsReview = 3, false
		rules.AdminBPS, rules.RedemptionBPS, rules.OnlineBPS, rules.RefundBPS = current.AdminBPS, current.RedemptionBPS, current.OnlineBPS, current.RefundBPS
		return tx.Save(&rules).Error
	})
	return &rules, err
}

func lockReferralRules(tx *gorm.DB) (*ReferralRules, error) {
	var rules ReferralRules
	// SQLite has no row locks. A no-op write acquires its writer reservation
	// before any wallet reads, avoiding a read-then-write upgrade race.
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		if err := tx.Model(&ReferralRules{}).Where("id = ?", 1).UpdateColumn("version", gorm.Expr("version")).Error; err != nil {
			return nil, err
		}
	}
	err := lockForUpdate(tx).First(&rules, 1).Error
	return &rules, err
}

func lockReferralUsers(tx *gorm.DB, userID int) (*User, *User, error) {
	var snapshot User
	if err := tx.Select("id", "inviter_id").First(&snapshot, userID).Error; err != nil {
		return nil, nil, err
	}
	ids := []int{userID}
	if snapshot.InviterId > 0 && snapshot.InviterId != userID {
		ids = append(ids, snapshot.InviterId)
	}
	slices.Sort(ids)
	var users []User
	if err := lockForUpdate(tx).Where("id IN ?", ids).Order("id").Find(&users).Error; err != nil {
		return nil, nil, err
	}
	var user, inviter *User
	for i := range users {
		if users[i].Id == userID {
			user = &users[i]
		} else {
			inviter = &users[i]
		}
	}
	if user == nil {
		return nil, nil, gorm.ErrRecordNotFound
	}
	if user.InviterId != snapshot.InviterId {
		return nil, nil, common.NewMessage("Invitation relationship changed; try again")
	}
	return user, inviter, nil
}

func referralQuota(quota, bps int) (int, error) {
	if quota < 0 || quota > common.MaxWalletQuota || bps < 0 || bps > 10000 {
		return 0, ErrInvalidUserQuotaAdjustment
	}
	return common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(int64(quota)).Mul(decimal.NewFromInt(int64(bps))).Div(decimal.NewFromInt(10000)).Floor())
}

// creditReferralTopUp must be called before the original wallet credit, in
// the same transaction. All entrypoints take the rules lock before user locks.
func creditReferralTopUp(tx *gorm.DB, userID, quota int, sourceType, sourceID string) error {
	rules, err := lockReferralRules(tx)
	if err != nil {
		return err
	}
	var count int64
	if err := tx.Model(&ReferralEntry{}).Where("source_type = ? AND source_id = ?", sourceType, sourceID).Count(&count).Error; err != nil {
		return err
	}
	if count != 0 {
		return common.NewMessage("This recharge has already been recorded")
	}
	user, inviter, err := lockReferralUsers(tx, userID)
	if err != nil {
		return err
	}
	enabled := false
	switch sourceType {
	case "admin_adjustment":
		enabled = rules.AdminEnabled
	case "redemption":
		enabled = rules.RedemptionEnabled
	case "online_topup":
		enabled = rules.OnlineEnabled
	default:
		return ErrInvalidUserQuotaAdjustment
	}
	rate := 0
	if rules.Enabled && enabled && !rules.NeedsReview {
		rate = rules.RateBPS
	}
	reward, err := referralQuota(quota, rate)
	if err != nil {
		return err
	}
	entry := ReferralEntry{SourceType: sourceType, SourceID: sourceID, InviteeID: user.Id, InviterID: user.InviterId, CreditedQuota: quota, RateBPS: rate, RuleVersion: rules.Version, Status: "skipped"}
	if inviter != nil && reward > 0 {
		if inviter.AffQuota < 0 || inviter.AffHistoryQuota < 0 || inviter.AffQuota > common.MaxWalletQuota-reward || inviter.AffHistoryQuota > common.MaxWalletQuota-reward {
			return ErrWalletQuotaLimitExceeded
		}
		if err := tx.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"aff_quota": gorm.Expr("aff_quota + ?", reward), "aff_history": gorm.Expr("aff_history + ?", reward)}).Error; err != nil {
			return err
		}
		entry.RewardQuota, entry.Status = reward, "credited"
	}
	return tx.Create(&entry).Error
}

func referralRequestHash(value any) (string, error) {
	data, err := common.Marshal(value)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(data)), nil
}

func referralRequestID(operatorID int, key string) (string, error) {
	if len(key) < 8 || len(key) > 96 || strings.TrimSpace(key) != key {
		return "", common.NewMessage("A valid request ID is required")
	}
	for _, c := range key {
		if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_') {
			return "", common.NewMessage("A valid request ID is required")
		}
	}
	return strconv.Itoa(operatorID) + ":" + key, nil
}

func referralReplay(tx *gorm.DB, kind, id, hash string) (*ReferralEntry, error) {
	var entry ReferralEntry
	err := tx.Where("source_type = ? AND source_id = ?", kind, id).First(&entry).Error
	if err == gorm.ErrRecordNotFound {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if entry.RequestHash != hash {
		return nil, common.NewMessage("Request ID was already used with different parameters")
	}
	return &entry, nil
}

func TransferReferralQuota(userID, quota int, all bool, requestID string) (*ReferralEntry, error) {
	id, err := referralRequestID(userID, requestID)
	if err != nil {
		return nil, err
	}
	if (all && quota != 0) || (!all && (quota <= 0 || quota > common.MaxWalletQuota)) {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	hash, err := referralRequestHash([]any{userID, quota, all})
	if err != nil {
		return nil, err
	}
	var result *ReferralEntry
	err = DB.Transaction(func(tx *gorm.DB) error {
		if _, err := lockReferralRules(tx); err != nil {
			return err
		}
		entry, err := referralReplay(tx, "transfer", id, hash)
		if err != nil {
			return err
		}
		if entry != nil {
			result = entry
			return nil
		}
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if user.AffQuota > common.MaxWalletQuota {
			return ErrWalletQuotaLimitExceeded
		}
		amount := quota
		if all {
			amount = user.AffQuota
		}
		if amount <= 0 || user.AffQuota < amount {
			return common.NewMessage("Invitation quota is insufficient!")
		}
		if user.Quota < -common.MaxWalletQuota || user.Quota > common.MaxWalletQuota-amount {
			return ErrWalletQuotaLimitExceeded
		}
		update := tx.Model(&User{}).Where("id = ? AND aff_quota >= ? AND quota <= ?", userID, amount, common.MaxWalletQuota-amount).Updates(map[string]any{"aff_quota": gorm.Expr("aff_quota - ?", amount), "quota": gorm.Expr("quota + ?", amount)})
		if update.Error != nil {
			return update.Error
		}
		if update.RowsAffected != 1 {
			return ErrWalletQuotaLimitExceeded
		}
		result = &ReferralEntry{SourceType: "transfer", SourceID: id, RequestHash: hash, InviteeID: userID, InviterID: userID, CreditedQuota: amount, RewardQuota: -amount, MainQuotaDelta: amount, BeforeQuota: user.Quota, AfterQuota: user.Quota + amount, Status: "transferred"}
		if err := tx.Create(result).Error; err != nil {
			return err
		}
		return queueReferralQuotaDelta(tx, userID, int64(amount))
	})
	if err == nil {
		syncReferralQuotaCacheAfterCommit()
		// The transfer credits the wallet; a balance back above the reminder
		// threshold lets the low-quota reminder fire again.
		rearmWalletQuotaReminderIfRecovered(userID)
	}
	return result, err
}

// referralClawback validates an optional inviter debit without changing gross rewards.
func referralClawback(inviter *User, quota, rate, operatorRole int) (int, int, error) {
	if operatorRole != common.RoleRootUser && operatorRole <= inviter.Role {
		return 0, 0, ErrUserQuotaPermission
	}
	if inviter.AffQuota < 0 || inviter.AffQuota > common.MaxWalletQuota || inviter.Quota < -common.MaxWalletQuota || inviter.Quota > common.MaxWalletQuota {
		return 0, 0, ErrWalletQuotaLimitExceeded
	}
	deduction, err := referralQuota(quota, rate)
	if err != nil {
		return 0, 0, err
	}
	reward := min(inviter.AffQuota, deduction)
	main := deduction - reward
	if inviter.Quota < -common.MaxWalletQuota+main {
		return 0, 0, ErrWalletQuotaLimitExceeded
	}
	return reward, main, nil
}

type ReferralRefundPreview struct {
	ClawbackRewards bool   `json:"clawback_rewards"`
	UserID          int    `json:"user_id"`
	Username        string `json:"username"`
	Quota           int    `json:"quota"`
	InviterID       int    `json:"inviter_id"`
	InviterUsername string `json:"inviter_username"`
	RateBPS         int    `json:"rate_bps"`
	RuleVersion     int64  `json:"rule_version"`
	RewardDeduction int    `json:"reward_deduction"`
	MainDeduction   int    `json:"main_deduction"`
	InviterQuota    int    `json:"inviter_quota"`
	InviterAffQuota int    `json:"inviter_aff_quota"`
	Fingerprint     string `json:"fingerprint"`
	ExpiresAt       int64  `json:"expires_at"`
}

func referralRefundSnapshot(tx *gorm.DB, userID, operatorRole int, expiresAt int64, clawbackRewards bool) (*ReferralRefundPreview, error) {
	rules, err := lockReferralRules(tx)
	if err != nil {
		return nil, err
	}
	user, inviter, err := lockReferralUsers(tx, userID)
	if err != nil {
		return nil, err
	}
	if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
		return nil, ErrUserQuotaPermission
	}
	if user.Quota <= 0 || user.Quota > common.MaxWalletQuota {
		return nil, common.NewMessage("Only a positive balance can be refunded")
	}
	preview := &ReferralRefundPreview{UserID: userID, Username: user.Username, Quota: user.Quota, RateBPS: rules.RateBPS, ClawbackRewards: clawbackRewards, RuleVersion: rules.Version, ExpiresAt: expiresAt}
	if clawbackRewards && inviter != nil {
		preview.InviterID, preview.InviterUsername = inviter.Id, inviter.Username
		preview.InviterQuota, preview.InviterAffQuota = inviter.Quota, inviter.AffQuota
		preview.RewardDeduction, preview.MainDeduction, err = referralClawback(inviter, user.Quota, rules.RateBPS, operatorRole)
		if err != nil {
			return nil, err
		}
	}
	preview.Fingerprint, err = referralRequestHash(preview)
	return preview, err
}

func PreviewReferralRefund(userID, operatorRole int, clawbackRewards bool) (*ReferralRefundPreview, error) {
	var preview *ReferralRefundPreview
	err := DB.Transaction(func(tx *gorm.DB) error {
		var err error
		preview, err = referralRefundSnapshot(tx, userID, operatorRole, common.GetTimestamp()+300, clawbackRewards)
		return err
	})
	return preview, err
}

func RefundReferralBalance(userID, operatorID, operatorRole int, requestID, fingerprint string, expiresAt int64, clawbackRewards bool) (*ReferralEntry, error) {
	id, err := referralRequestID(operatorID, requestID)
	if err != nil {
		return nil, err
	}
	hash, err := referralRequestHash([]any{userID, fingerprint, expiresAt, clawbackRewards})
	if err != nil {
		return nil, err
	}
	var result *ReferralEntry
	err = DB.Transaction(func(tx *gorm.DB) error {
		if _, err := lockReferralRules(tx); err != nil {
			return err
		}
		entry, err := referralReplay(tx, "refund", id, hash)
		if err != nil {
			return err
		}
		if entry != nil {
			var users []User
			if err := tx.Where("id IN ?", []int{userID, entry.InviterID}).Find(&users).Error; err != nil {
				return err
			}
			for _, user := range users {
				if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
					return ErrUserQuotaPermission
				}
			}
			result = entry
			return nil
		}
		if expiresAt < common.GetTimestamp() || expiresAt > common.GetTimestamp()+300 {
			return common.NewMessage("Refund preview expired; preview again")
		}
		preview, err := referralRefundSnapshot(tx, userID, operatorRole, expiresAt, clawbackRewards)
		if err != nil {
			return err
		}
		if preview.Fingerprint != fingerprint {
			return common.NewMessage("Balance or referral rules changed; preview the refund again")
		}
		if err := tx.Model(&User{}).Where("id = ?", userID).UpdateColumn("quota", 0).Error; err != nil {
			return err
		}
		if preview.InviterID > 0 {
			if err := tx.Model(&User{}).Where("id = ?", preview.InviterID).Updates(map[string]any{"aff_quota": gorm.Expr("aff_quota - ?", preview.RewardDeduction), "quota": gorm.Expr("quota - ?", preview.MainDeduction)}).Error; err != nil {
				return err
			}
		}
		status := "refunded"
		if !clawbackRewards {
			status = "refunded_without_clawback"
		} else if preview.InviterID == 0 {
			status = "no_inviter"
		}
		result = &ReferralEntry{SourceType: "refund", ClawbackRewards: clawbackRewards, SourceID: id, RequestHash: hash, InviteeID: userID, InviterID: preview.InviterID, OperatorID: operatorID, CreditedQuota: preview.Quota, RateBPS: preview.RateBPS, RewardQuota: -preview.RewardDeduction, MainQuotaDelta: -preview.MainDeduction, BeforeQuota: preview.Quota, AfterQuota: 0, RuleVersion: preview.RuleVersion, Status: status}
		if err := tx.Create(result).Error; err != nil {
			return err
		}
		if err := queueReferralQuotaDelta(tx, userID, -int64(preview.Quota)); err != nil {
			return err
		}
		if preview.InviterID > 0 {
			return queueReferralQuotaDelta(tx, preview.InviterID, -int64(preview.MainDeduction))
		}
		return nil
	})
	if err == nil {
		syncReferralQuotaCacheAfterCommit()
	}
	return result, err
}

func GetReferralEntries(userID, page, pageSize int) ([]ReferralEntry, int64, error) {
	query := DB.Model(&ReferralEntry{}).Where("(inviter_id = ? OR (invitee_id = ? AND source_type = ?)) AND source_type <> ?", userID, userID, "refund", "adjustment")
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var rows []ReferralEntry
	err := query.Order("id desc").Offset((page - 1) * pageSize).Limit(pageSize).Find(&rows).Error
	return rows, total, err
}
