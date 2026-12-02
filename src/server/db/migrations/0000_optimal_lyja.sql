CREATE TYPE "public"."asset_kind" AS ENUM('photo', 'render', 'pano360', 'floorplan', 'scan');--> statement-breakpoint
CREATE TYPE "public"."eval_run_status" AS ENUM('draft', 'running', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'postprocessing', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."video_mode" AS ENUM('recorrido', 'antes_despues', 'todo_virtual');--> statement-breakpoint
CREATE TABLE "agency" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"logo_path" text,
	"branding" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asset" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"room_id" uuid,
	"parent_asset_id" uuid,
	"kind" "asset_kind" NOT NULL,
	"storage_path" text NOT NULL,
	"meta" jsonb NOT NULL,
	"remote_url" text,
	"remote_url_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_case" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"eval_run_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"start_asset_id" uuid NOT NULL,
	"end_asset_id" uuid
);
--> statement-breakpoint
CREATE TABLE "eval_presentation" (
	"rater_id" uuid NOT NULL,
	"eval_case_id" uuid NOT NULL,
	"order" jsonb NOT NULL,
	CONSTRAINT "eval_presentation_rater_id_eval_case_id_pk" PRIMARY KEY("rater_id","eval_case_id")
);
--> statement-breakpoint
CREATE TABLE "eval_rater" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"eval_run_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_rater_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "eval_rating" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"video_job_id" uuid NOT NULL,
	"rater_id" uuid NOT NULL,
	"scores" jsonb NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_rating_job_rater_uq" UNIQUE("video_job_id","rater_id")
);
--> statement-breakpoint
CREATE TABLE "eval_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"base_spec" jsonb NOT NULL,
	"targets" jsonb NOT NULL,
	"estimated_cost_usd" numeric(10, 4),
	"cost_cap_usd" numeric(10, 4),
	"status" "eval_run_status" DEFAULT 'draft' NOT NULL,
	"launch_key" text,
	"launched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_run_launch_key_unique" UNIQUE("launch_key")
);
--> statement-breakpoint
CREATE TABLE "image_analysis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_pair_hash" text NOT NULL,
	"start_asset_id" uuid NOT NULL,
	"end_asset_id" uuid,
	"result" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_analysis_asset_pair_hash_unique" UNIQUE("asset_pair_hash")
);
--> statement-breakpoint
CREATE TABLE "music_track" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"mood" text,
	"bpm" integer,
	"duration_s" integer,
	"storage_path" text NOT NULL,
	"source_url" text,
	"license" text,
	"downloaded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "prompt_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"video_model" text NOT NULL,
	"mode" "video_mode" NOT NULL,
	"version" integer NOT NULL,
	"template" text NOT NULL,
	"negative_prompt" text DEFAULT '' NOT NULL,
	"notes" text,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompt_template_version_uq" UNIQUE("video_model","mode","version")
);
--> statement-breakpoint
CREATE TABLE "property" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"title" text NOT NULL,
	"address" text,
	"start_asset_id" uuid,
	"end_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "room" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"name" text NOT NULL,
	"area_m2" numeric(8, 2),
	"geometry" jsonb
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"default_model_key" text,
	"default_template_version" integer,
	"cap_run_usd" numeric(10, 4) DEFAULT 50 NOT NULL,
	"cap_month_usd" numeric(10, 4) DEFAULT 150 NOT NULL,
	"cap_job_usd" numeric(10, 4) DEFAULT 5 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_single_row" CHECK ("settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "video_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"start_asset_id" uuid NOT NULL,
	"end_asset_id" uuid,
	"eval_case_id" uuid,
	"spec" jsonb NOT NULL,
	"user_intent" text,
	"image_analysis_id" uuid,
	"prompt_template_id" uuid,
	"compiled_prompt" text NOT NULL,
	"negative_prompt" text,
	"provider" text NOT NULL,
	"model_key" text NOT NULL,
	"model" text NOT NULL,
	"duration_requested_s" integer NOT NULL,
	"duration_target_s" integer NOT NULL,
	"aspect_ratio" text DEFAULT '16:9' NOT NULL,
	"first_frame_only" boolean DEFAULT false NOT NULL,
	"seed" integer,
	"params" jsonb NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"provider_request_id" text,
	"idempotency_key" text NOT NULL,
	"raw_output_path" text,
	"output_path" text,
	"cost_usd" numeric(10, 4),
	"cost_estimated" boolean DEFAULT true NOT NULL,
	"duration_s" numeric(6, 2),
	"latency_ms" integer,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_poll_at" timestamp with time zone,
	"locked_until" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_job_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "video_job_provider_request_uq" UNIQUE("provider","provider_request_id")
);
--> statement-breakpoint
ALTER TABLE "asset" ADD CONSTRAINT "asset_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset" ADD CONSTRAINT "asset_room_id_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."room"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset" ADD CONSTRAINT "asset_parent_asset_id_asset_id_fk" FOREIGN KEY ("parent_asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_case" ADD CONSTRAINT "eval_case_eval_run_id_eval_run_id_fk" FOREIGN KEY ("eval_run_id") REFERENCES "public"."eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_case" ADD CONSTRAINT "eval_case_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_case" ADD CONSTRAINT "eval_case_start_asset_id_asset_id_fk" FOREIGN KEY ("start_asset_id") REFERENCES "public"."asset"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_case" ADD CONSTRAINT "eval_case_end_asset_id_asset_id_fk" FOREIGN KEY ("end_asset_id") REFERENCES "public"."asset"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_presentation" ADD CONSTRAINT "eval_presentation_rater_id_eval_rater_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."eval_rater"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_presentation" ADD CONSTRAINT "eval_presentation_eval_case_id_eval_case_id_fk" FOREIGN KEY ("eval_case_id") REFERENCES "public"."eval_case"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_rater" ADD CONSTRAINT "eval_rater_eval_run_id_eval_run_id_fk" FOREIGN KEY ("eval_run_id") REFERENCES "public"."eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_rating" ADD CONSTRAINT "eval_rating_video_job_id_video_job_id_fk" FOREIGN KEY ("video_job_id") REFERENCES "public"."video_job"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_rating" ADD CONSTRAINT "eval_rating_rater_id_eval_rater_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."eval_rater"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "image_analysis" ADD CONSTRAINT "image_analysis_start_asset_id_asset_id_fk" FOREIGN KEY ("start_asset_id") REFERENCES "public"."asset"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "image_analysis" ADD CONSTRAINT "image_analysis_end_asset_id_asset_id_fk" FOREIGN KEY ("end_asset_id") REFERENCES "public"."asset"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property" ADD CONSTRAINT "property_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property" ADD CONSTRAINT "property_start_asset_id_asset_id_fk" FOREIGN KEY ("start_asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property" ADD CONSTRAINT "property_end_asset_id_asset_id_fk" FOREIGN KEY ("end_asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room" ADD CONSTRAINT "room_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_start_asset_id_asset_id_fk" FOREIGN KEY ("start_asset_id") REFERENCES "public"."asset"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_end_asset_id_asset_id_fk" FOREIGN KEY ("end_asset_id") REFERENCES "public"."asset"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_eval_case_id_eval_case_id_fk" FOREIGN KEY ("eval_case_id") REFERENCES "public"."eval_case"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_image_analysis_id_image_analysis_id_fk" FOREIGN KEY ("image_analysis_id") REFERENCES "public"."image_analysis"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_job" ADD CONSTRAINT "video_job_prompt_template_id_prompt_template_id_fk" FOREIGN KEY ("prompt_template_id") REFERENCES "public"."prompt_template"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_property_idx" ON "asset" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "video_job_status_idx" ON "video_job" USING btree ("status","next_poll_at");--> statement-breakpoint
CREATE INDEX "video_job_eval_case_idx" ON "video_job" USING btree ("eval_case_id");