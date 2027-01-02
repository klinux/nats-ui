package handler

import (
	"context"
	"errors"
	"log"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go/jetstream"
)

// kvHistoryEntry is one revision of a key. Value is empty for DEL and PURGE.
type kvHistoryEntry struct {
	Value     string    `json:"value"`
	Revision  uint64    `json:"revision"`
	Operation string    `json:"operation"` // PUT, DEL or PURGE
	Created   time.Time `json:"created"`
}

// KeyHistory returns every revision the bucket still keeps for a key, newest
// first. How many that is depends on the bucket's history setting (at most 64).
func (h *KVHandler) KeyHistory(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()

	key := c.Param("key")
	if !isKVKey(key) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid key: use letters, digits and - / _ = ."})
		return
	}

	kv, err := h.nc.JS().KeyValue(ctx, c.Param("bucket"))
	if err != nil {
		c.JSON(kvErrorStatus(err), gin.H{"error": err.Error()})
		return
	}

	entries, err := kv.History(ctx, key)
	if err != nil {
		c.JSON(kvErrorStatus(err), gin.H{"error": err.Error()})
		return
	}

	out := make([]kvHistoryEntry, 0, len(entries))
	for _, e := range entries {
		out = append(out, kvHistoryEntry{
			Value:     string(e.Value()),
			Revision:  e.Revision(),
			Operation: kvOperation(e.Operation()),
			Created:   e.Created(),
		})
	}
	slices.Reverse(out)
	c.JSON(http.StatusOK, out)
}

// validKVKey is the key rule NATS KV applies. Wildcards would turn a history
// lookup into a scan of other keys.
var validKVKey = regexp.MustCompile(`^[-/_=.a-zA-Z0-9]+$`)

func isKVKey(key string) bool {
	return len(key) <= 1024 && validKVKey.MatchString(key) &&
		!strings.HasPrefix(key, ".") && !strings.HasSuffix(key, ".")
}

// kvOperation names an operation the way the NATS CLI does.
func kvOperation(op jetstream.KeyValueOp) string {
	switch op {
	case jetstream.KeyValueDelete:
		return "DEL"
	case jetstream.KeyValuePurge:
		return "PURGE"
	default:
		return "PUT"
	}
}

// kvErrorStatus maps a KV lookup failure to an HTTP status.
func kvErrorStatus(err error) int {
	switch {
	case errors.Is(err, jetstream.ErrBucketNotFound), errors.Is(err, jetstream.ErrKeyNotFound):
		return http.StatusNotFound
	case errors.Is(err, jetstream.ErrInvalidKey), errors.Is(err, jetstream.ErrInvalidBucketName):
		return http.StatusBadRequest
	default:
		log.Printf("kv: %v", err)
		return jetStreamStatus(err)
	}
}
