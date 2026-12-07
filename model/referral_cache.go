package model

import (
	"context"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// A durable, per-wallet ordered outbox makes a lost Redis response safe to
// retry. Cache hydration includes the database sequence, so it cannot replay
// a delta already represented by a newly hydrated database balance.
type ReferralCacheDelta struct {
	ID       int   `gorm:"primaryKey"`
	UserID   int   `gorm:"uniqueIndex:ux_referral_cache_sequence"`
	Sequence int64 `gorm:"type:bigint;uniqueIndex:ux_referral_cache_sequence"`
	Delta    int64 `gorm:"type:bigint"`
	Applied  bool  `gorm:"index"`
}

func queueReferralQuotaDelta(tx *gorm.DB, userID int, delta int64) error {
	if delta == 0 {
		return nil
	}
	if err := tx.Model(&User{}).Where("id = ?", userID).UpdateColumn("referral_version", gorm.Expr("referral_version + 1")).Error; err != nil {
		return err
	}
	var user User
	if err := tx.Select("id", "referral_version").First(&user, userID).Error; err != nil {
		return err
	}
	return tx.Create(&ReferralCacheDelta{UserID: userID, Sequence: user.ReferralVersion, Delta: delta}).Error
}

func getReferralQuotaVersionKey(userID int) string {
	return fmt.Sprintf("referral:quota:version:{user:%d}", userID)
}

func SyncReferralQuotaCache() error {
	var rows []ReferralCacheDelta
	if err := DB.Where("applied = ?", false).Order("id").Limit(200).Find(&rows).Error; err != nil {
		return err
	}
	const script = `
local floor = tonumber(redis.call('GET', KEYS[2]) or '0')
local incoming = tonumber(ARGV[1])
if floor < incoming then redis.call('SET', KEYS[2], ARGV[1]) end
if redis.call('EXISTS', KEYS[1]) == 0 then return 1 end
local current = tonumber(redis.call('HGET', KEYS[1], 'ReferralVersion') or '0')
if current >= incoming then return 1 end
if current + 1 ~= incoming then return 0 end
if redis.call('HEXISTS', KEYS[1], 'Quota') == 0 then return 1 end
redis.call('HINCRBY', KEYS[1], 'Quota', ARGV[2])
redis.call('HSET', KEYS[1], 'ReferralVersion', ARGV[1])
return 1`
	for _, row := range rows {
		if common.RedisEnabled {
			applied, err := common.RDB.Eval(context.Background(), script, []string{getUserCacheKey(row.UserID), getReferralQuotaVersionKey(row.UserID)}, row.Sequence, row.Delta).Int()
			if err != nil {
				return err
			}
			if applied == 0 {
				continue
			}
		}
		if err := DB.Model(&ReferralCacheDelta{}).Where("id = ?", row.ID).UpdateColumn("applied", true).Error; err != nil {
			return err
		}
	}
	return nil
}

func syncReferralQuotaCacheAfterCommit() {
	if err := SyncReferralQuotaCache(); err != nil {
		common.SysError(fmt.Sprintf("referral quota cache sync pending: %s", err))
	}
}

func InitReferralCacheSync() {
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			syncReferralQuotaCacheAfterCommit()
		}
	}()
}
