package requestplugin

import (
	"bytes"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

// riskFilterPlugin and riskFilterCode are the rejections the risk control
// counts: the request-filter plugin's, never another plugin's or a failure.
const (
	riskFilterPlugin = "request-filter"
	riskFilterCode   = "request_filtered"
)

// maxRiskPayloadBytes bounds the request text kept with a risk control
// event, the size of a TEXT column.
const maxRiskPayloadBytes = 64*1024 - 1

// Members whose string value names an image or a file by URL or id. A url
// member of an object under one of them names it too, as an image_url part
// does.
var (
	riskImageMembers = []string{"image_url", "image_urls", "input_image", "image", "images", "mask", "source"}
	riskFileMembers  = []string{"file", "file_url", "file_urls", "file_data", "file_id", "fileUri", "file_uri", "input_file", "video_url", "audio_url"}
)

// recordRiskRejection hands a request-filter rejection to the risk control.
func recordRiskRejection(c *gin.Context, rejected *Rejection) {
	if rejected.Plugin != riskFilterPlugin || rejected.Code != riskFilterCode || !service.RiskControlEnabled() {
		return
	}
	text, truncated := riskPayloadText(rejected.Body)
	service.RecordRiskEvent(c, service.RiskRejection{
		InstanceID:   rejected.Instance,
		InstanceName: rejected.InstanceName,
		RuleID:       rejected.RuleID,
		Matched:      rejected.Matched,
		Stage:        rejected.Stage,
		Model:        rejected.Model,
		Path:         rejected.Path,
		Text:         text,
		Truncated:    truncated,
	})
}

// riskPayloadText is the text of a rejected stage body that the risk control
// keeps: inline media become "[media:N]" as a stage hook reads them, and
// media named by URL or id "[image]" or "[file]". It is cut at a character
// boundary to maxRiskPayloadBytes; truncated reports a cut.
func riskPayloadText(body []byte) (string, bool) {
	if len(body) == 0 {
		return "", false
	}
	view, _ := scanMedia(body)
	text := string(view)
	if gjson.ValidBytes(view) {
		var out bytes.Buffer
		out.Grow(len(view))
		writeRiskText(gjson.ParseBytes(view), "", "", &out)
		text = out.String()
	}
	if len(text) <= maxRiskPayloadBytes {
		return text, false
	}
	cut := maxRiskPayloadBytes
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut], true
}

// writeRiskText copies value to out with each media link replaced. key is
// the member that holds value, or holds the array that does; parent is the
// member of the object that holds key.
func writeRiskText(value gjson.Result, key, parent string, out *bytes.Buffer) {
	switch {
	case value.IsObject():
		out.WriteByte('{')
		first := true
		value.ForEach(func(name, member gjson.Result) bool {
			if !first {
				out.WriteByte(',')
			}
			first = false
			out.WriteString(name.Raw)
			out.WriteByte(':')
			writeRiskText(member, name.String(), key, out)
			return true
		})
		out.WriteByte('}')
	case value.IsArray():
		out.WriteByte('[')
		first := true
		value.ForEach(func(_, item gjson.Result) bool {
			if !first {
				out.WriteByte(',')
			}
			first = false
			writeRiskText(item, key, parent, out)
			return true
		})
		out.WriteByte(']')
	case value.Type == gjson.String && value.Str != "" && !strings.HasPrefix(value.Str, "[media:"):
		owner := key
		if key == "url" {
			owner = parent
		}
		switch {
		case slices.Contains(riskImageMembers, owner):
			out.WriteString(`"[image]"`)
		case slices.Contains(riskFileMembers, owner):
			out.WriteString(`"[file]"`)
		default:
			out.WriteString(value.Raw)
		}
	default:
		out.WriteString(value.Raw)
	}
}
