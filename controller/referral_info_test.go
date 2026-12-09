package controller

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestGetReferralInfo(t *testing.T) {
	oldDB := model.DB
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.ReferralRules{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = oldDB
		sqlDB, err := db.DB()
		if err == nil {
			assert.NoError(t, sqlDB.Close())
		}
	})

	oldGinMode := gin.Mode()
	gin.SetMode(gin.TestMode)
	t.Cleanup(func() { gin.SetMode(oldGinMode) })
	call := func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(recorder)
		ctx.Set("id", 27)
		ctx.Set("role", 1)
		ctx.Request = httptest.NewRequest(http.MethodGet, "/api/user/referral/info", nil)
		GetReferralInfo(ctx)
		return recorder
	}

	t.Run("returns only configured user referral information", func(t *testing.T) {
		for _, rate := range []int{425, 1} {
			rules := model.ReferralRules{
				ID: 1, Enabled: true, RateBPS: rate,
				AdminEnabled: true, RedemptionEnabled: true, OnlineEnabled: true,
			}
			require.NoError(t, model.DB.Create(&rules).Error)
			recorder := call()
			assert.Equal(t, http.StatusOK, recorder.Code)
			assert.JSONEq(t, `{"success":true,"message":"","data":{"enabled":true,"rate_bps":`+strconv.Itoa(rate)+`}}`, recorder.Body.String())
			require.NoError(t, model.DB.Delete(&model.ReferralRules{}, 1).Error)
		}
	})

	t.Run("enabled requires the master switch and a reviewed enabled source", func(t *testing.T) {
		cases := []struct {
			name  string
			rules model.ReferralRules
			want  bool
		}{
			{name: "master switch off", rules: model.ReferralRules{Enabled: false, RateBPS: 425, AdminEnabled: true}},
			{name: "all sources off", rules: model.ReferralRules{Enabled: true, RateBPS: 425}},
			{name: "needs review", rules: model.ReferralRules{Enabled: true, RateBPS: 425, AdminEnabled: true, NeedsReview: true}},
			{name: "admin source", rules: model.ReferralRules{Enabled: true, RateBPS: 425, AdminEnabled: true}, want: true},
			{name: "redemption source", rules: model.ReferralRules{Enabled: true, RateBPS: 425, RedemptionEnabled: true}, want: true},
			{name: "online source", rules: model.ReferralRules{Enabled: true, RateBPS: 425, OnlineEnabled: true}, want: true},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				rules := tc.rules
				rules.ID = 1
				require.NoError(t, model.DB.Create(&rules).Error)
				recorder := call()
				assert.Equal(t, http.StatusOK, recorder.Code)
				want := `{"success":true,"message":"","data":{"enabled":false,"rate_bps":425}}`
				if tc.want {
					want = `{"success":true,"message":"","data":{"enabled":true,"rate_bps":425}}`
				}
				assert.JSONEq(t, want, recorder.Body.String())
				require.NoError(t, model.DB.Delete(&model.ReferralRules{}, 1).Error)
			})
		}
	})

	t.Run("query error does not return a fallback rate", func(t *testing.T) {
		recorder := call()
		assert.Equal(t, http.StatusOK, recorder.Code)
		assert.JSONEq(t, `{"success":false,"message":"record not found"}`, recorder.Body.String())
	})
}
