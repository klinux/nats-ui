package main

import (
	"fmt"
	"log"
	"os"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/middleware"
)

// newAuditLogger writes audit entries to stdout and, when AUDIT_SUBJECT is
// set, publishes them to that subject on pub as well.
func newAuditLogger(cfg *config.Config, pub audit.Publisher) (*audit.Logger, error) {
	if cfg.AuditSubject == "" {
		return audit.New(os.Stdout, nil, ""), nil
	}
	if !middleware.IsPublishSubject(cfg.AuditSubject) {
		return nil, fmt.Errorf("AUDIT_SUBJECT %q must be a literal subject: no wildcards, spaces or empty tokens", cfg.AuditSubject)
	}
	log.Printf("audit: publishing entries to %s", cfg.AuditSubject)
	return audit.New(os.Stdout, pub, cfg.AuditSubject), nil
}
