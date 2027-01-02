package main

import (
	"log"
	"net/http"
	"os"
	"strconv"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/handler"
	"nats-ui-backend/internal/metrics"
	"nats-ui-backend/internal/middleware"
	natsclient "nats-ui-backend/internal/nats"
)

// defaultRateLimitRPS is the per-IP request rate used when none is configured.
const defaultRateLimitRPS = 20

// newRouter wires every HTTP route. It is kept separate from main so the route
// table (auth groups in particular) can be exercised in tests.
func newRouter(
	cfg *config.Config,
	nc *natsclient.Client,
	m *metrics.App,
	auth *middleware.AuthMiddleware,
	authH *handler.AuthHandler,
	oauth2H *handler.OAuth2Handler,
	serverH *handler.ServerHandler,
	streamsH *handler.StreamsHandler,
	consumersH *handler.ConsumersHandler,
	kvH *handler.KVHandler,
	objH *handler.ObjectStoreHandler,
	messagesH *handler.MessagesHandler,
	benchH *handler.BenchHandler,
	auditLog *audit.Logger,
) *gin.Engine {
	// Router
	if os.Getenv("GIN_MODE") == "" {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.Default()

	// First, so every answer is counted, rate-limited and refused ones included.
	r.Use(middleware.RecordRequests(m))

	// Trust no proxy by default: gin otherwise honours X-Forwarded-For from
	// anyone, letting a client fake its IP and bypass the rate limiter.
	if err := r.SetTrustedProxies(cfg.TrustedProxiesList()); err != nil {
		log.Printf("router: invalid TRUSTED_PROXIES, trusting none: %v", err)
		if err := r.SetTrustedProxies(nil); err != nil {
			log.Printf("router: failed to clear trusted proxies: %v", err)
		}
	}

	// CORS
	origins := cfg.CORSOriginsList()
	allowCredentials := origins[0] != "*"
	r.Use(cors.New(cors.Config{
		AllowOrigins:     origins,
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Authorization", "Content-Type"},
		AllowCredentials: allowCredentials,
	}))

	// Rate limiting
	rps, err := strconv.ParseFloat(cfg.RateLimitRPS, 64)
	if err != nil || rps <= 0 {
		if cfg.RateLimitRPS != "" && err != nil {
			log.Printf("router: invalid RATE_LIMIT_RPS %q, falling back to %d", cfg.RateLimitRPS, defaultRateLimitRPS)
		}
		rps = defaultRateLimitRPS
	}
	r.Use(middleware.RateLimit(rps))
	r.Use(middleware.LimitJSONBody(middleware.DefaultMaxJSONBody))

	// Validation helpers
	validateName := middleware.ValidatePathParam("name")
	validateConsumer := middleware.ValidatePathParam("consumer")
	validateBucket := middleware.ValidatePathParam("bucket")
	validateAccount := middleware.ValidatePathParam("account")

	// Every change, refused ones and logins included, gets one audit entry.
	// It sits ahead of auth so it also records requests auth turns away. The
	// stream ticket is skipped: each live view asks for one and it changes
	// nothing.
	api := r.Group("/api", audit.Middleware(auditLog, "/api/auth/stream-ticket"))

	// Public routes
	{
		api.GET("/health", serverH.Health)
		api.POST("/auth/login", authH.Login)
		api.GET("/auth/oauth2/providers", oauth2H.ListProviders)
		api.GET("/auth/oauth2/:provider/authorize", oauth2H.Authorize)
		api.GET("/auth/oauth2/:provider/callback", oauth2H.Callback)
	}

	// Protected routes
	// Viewers may read everything; the stream ticket is a POST but only opens
	// live (read-only) views.
	protected := api.Group("", auth.RequireAuth(), middleware.ReadOnlyForViewers("/api/auth/stream-ticket"))
	{
		protected.GET("/auth/me", authH.Me)
		protected.POST("/auth/stream-ticket", authH.StreamTicket)

		// Server monitoring
		protected.GET("/server/info", serverH.Info)
		protected.GET("/server/connections", serverH.Connections)
		protected.GET("/server/jetstream", serverH.JetStreamInfo)
		protected.GET("/server/subscriptions", serverH.Subscriptions)
		protected.GET("/server/routes", serverH.Routes)
		protected.GET("/server/gateways", serverH.Gateways)
		protected.GET("/server/leafnodes", serverH.Leafnodes)
		protected.GET("/server/accounts", serverH.Accounts)
		protected.GET("/server/accounts/:account", validateAccount, serverH.AccountDetail)
		protected.GET("/server/varz", serverH.ServerVarz)
		protected.GET("/server/healthz", serverH.HealthCheck)

		// Streams
		protected.GET("/streams", streamsH.List)
		protected.POST("/streams", streamsH.Create)
		protected.GET("/streams/:name", validateName, streamsH.Get)
		protected.PUT("/streams/:name", validateName, streamsH.Update)
		protected.DELETE("/streams/:name", validateName, streamsH.Delete)
		protected.POST("/streams/:name/purge", validateName, streamsH.Purge)
		protected.POST("/streams/:name/seal", validateName, streamsH.Seal)
		protected.GET("/streams/:name/messages", validateName, streamsH.GetMessages)

		// Consumers
		protected.GET("/consumers", consumersH.ListAll)
		protected.GET("/streams/:name/consumers", validateName, consumersH.List)
		protected.POST("/streams/:name/consumers", validateName, consumersH.Create)
		protected.GET("/streams/:name/consumers/:consumer", validateName, validateConsumer, consumersH.Get)
		protected.PUT("/streams/:name/consumers/:consumer", validateName, validateConsumer, consumersH.Update)
		protected.DELETE("/streams/:name/consumers/:consumer", validateName, validateConsumer, consumersH.Delete)
		protected.POST("/streams/:name/consumers/:consumer/pause", validateName, validateConsumer, consumersH.Pause)
		protected.POST("/streams/:name/consumers/:consumer/resume", validateName, validateConsumer, consumersH.Resume)
		protected.POST("/streams/:name/consumers/:consumer/next", validateName, validateConsumer, consumersH.NextMessage)

		// KV Store
		protected.GET("/kv", kvH.ListBuckets)
		protected.POST("/kv", kvH.CreateBucket)
		protected.DELETE("/kv/:bucket", validateBucket, kvH.DeleteBucket)
		protected.GET("/kv/:bucket/keys", validateBucket, kvH.ListKeys)
		protected.GET("/kv/:bucket/keys/:key", validateBucket, kvH.GetValue)
		protected.GET("/kv/:bucket/keys/:key/history", validateBucket, kvH.KeyHistory)
		protected.PUT("/kv/:bucket/keys/:key", validateBucket, kvH.PutValue)
		protected.DELETE("/kv/:bucket/keys/:key", validateBucket, kvH.DeleteKey)

		// Object Store
		protected.GET("/objectstore", objH.ListBuckets)
		protected.POST("/objectstore", objH.CreateBucket)
		protected.GET("/objectstore/:bucket", validateBucket, objH.GetBucket)
		protected.DELETE("/objectstore/:bucket", validateBucket, objH.DeleteBucket)
		protected.GET("/objectstore/:bucket/objects", validateBucket, objH.ListObjects)
		protected.GET("/objectstore/:bucket/objects/:name", validateBucket, validateName, objH.GetObject)
		protected.PUT("/objectstore/:bucket/objects/:name", validateBucket, validateName, objH.PutObject)
		protected.DELETE("/objectstore/:bucket/objects/:name", validateBucket, validateName, objH.DeleteObject)
		protected.GET("/objectstore/:bucket/objects/:name/info", validateBucket, validateName, objH.GetObjectInfo)

		// Messages
		protected.POST("/messages/publish", messagesH.Publish)
		protected.POST("/messages/request", messagesH.RequestReply)
		protected.GET("/messages/subjects", messagesH.ActiveSubjects)

		// Benchmark
		protected.POST("/bench", benchH.Run)
	}

	// Server-Sent Events routes.
	//
	// EventSource cannot set an Authorization header, so these authenticate with
	// a short-lived, SSE-scoped ticket in the query string (see
	// middleware.RequireStreamAuth) instead of the session token.
	total, perUser := cfg.StreamLimits()
	stream := api.Group("", auth.RequireStreamAuth(),
		middleware.LimitStreams(middleware.StreamLimits{Total: total, PerUser: perUser, Observer: m}))
	{
		stream.GET("/server/events", serverH.SystemEvents)
		stream.GET("/messages/subscribe", messagesH.Subscribe)
		stream.GET("/kv/:bucket/watch", validateBucket, kvH.WatchKeys)
	}

	// The API port is public: it serves metrics only behind METRICS_TOKEN.
	// With METRICS_ADDR set they live on their own listener instead.
	if cfg.MetricsOnAPI() {
		r.GET("/metrics", gin.WrapH(metrics.Handler(m.Registry(), cfg.MetricsToken)))
	}

	// SPA fallback for client-side routing
	r.NoRoute(func(c *gin.Context) {
		if _, err := os.Stat("./static/index.html"); err == nil {
			c.File("./static/index.html")
			return
		}
		// Without a built frontend there is nothing to fall back to; saying so
		// beats answering 200 with an empty body.
		c.JSON(http.StatusNotFound, gin.H{"error": "not found"})
	})

	return r
}
