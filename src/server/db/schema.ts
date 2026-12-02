import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Branding, VideoSpec } from "@/server/spec/types";

// ─── Enums ──────────────────────────────────────────────────────────────────

export const assetKind = pgEnum("asset_kind", ["photo", "render", "pano360", "floorplan", "scan"]);
export const videoMode = pgEnum("video_mode", ["recorrido", "antes_despues", "todo_virtual"]);
export const jobStatus = pgEnum("job_status", [
  "queued",
  "running",
  "postprocessing",
  "done",
  "failed",
]);
export const evalRunStatus = pgEnum("eval_run_status", ["draft", "running", "done", "cancelled"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const usd = (name: string) => numeric(name, { precision: 10, scale: 4, mode: "number" });

// ─── Agency / property / assets ─────────────────────────────────────────────

export const agency = pgTable("agency", {
  id: id(),
  name: text("name").notNull(),
  logoPath: text("logo_path"),
  branding: jsonb("branding").$type<Branding>().notNull(),
  createdAt: createdAt(),
});

/** A property doubles as an eval "case": its chosen start/end frames. */
export const property = pgTable("property", {
  id: id(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agency.id),
  title: text("title").notNull(),
  address: text("address"),
  startAssetId: uuid("start_asset_id").references((): AnyPgColumn => asset.id, {
    onDelete: "set null",
  }),
  endAssetId: uuid("end_asset_id").references((): AnyPgColumn => asset.id, {
    onDelete: "set null",
  }),
  /** Admin-edited VideoSpec; null = use the prefill from the current analysis. */
  spec: jsonb("spec").$type<VideoSpec>(),
  createdAt: createdAt(),
});

export const room = pgTable("room", {
  id: id(),
  propertyId: uuid("property_id")
    .notNull()
    .references(() => property.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  areaM2: numeric("area_m2", { precision: 8, scale: 2, mode: "number" }),
  geometry: jsonb("geometry"),
});

export type AssetMeta = {
  width: number;
  height: number;
  mime: string;
  bytes: number;
  sha256: string;
  originalName?: string;
  crop?: { x: number; y: number; width: number; height: number };
};

export const asset = pgTable(
  "asset",
  {
    id: id(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    roomId: uuid("room_id").references(() => room.id, { onDelete: "set null" }),
    /** Set on crops: the original upload this asset was derived from. */
    parentAssetId: uuid("parent_asset_id").references((): AnyPgColumn => asset.id, {
      onDelete: "set null",
    }),
    kind: assetKind("kind").notNull(),
    storagePath: text("storage_path").notNull(),
    meta: jsonb("meta").$type<AssetMeta>().notNull(),
    /** Public URL on fal storage so providers can fetch the image. */
    remoteUrl: text("remote_url"),
    remoteUrlExpiresAt: timestamp("remote_url_expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("asset_property_idx").on(t.propertyId)],
);

// ─── Analysis & templates ───────────────────────────────────────────────────

export const imageAnalysis = pgTable("image_analysis", {
  id: id(),
  assetPairHash: text("asset_pair_hash").notNull().unique(),
  startAssetId: uuid("start_asset_id")
    .notNull()
    .references(() => asset.id, { onDelete: "cascade" }),
  endAssetId: uuid("end_asset_id").references(() => asset.id, { onDelete: "cascade" }),
  result: jsonb("result").notNull(),
  model: text("model").notNull(),
  createdAt: createdAt(),
});

export const promptTemplate = pgTable(
  "prompt_template",
  {
    id: id(),
    /** Model key from the registry (e.g. "veo31-fast"). */
    videoModel: text("video_model").notNull(),
    mode: videoMode("mode").notNull(),
    version: integer("version").notNull(),
    template: text("template").notNull(),
    negativePrompt: text("negative_prompt").notNull().default(""),
    notes: text("notes"),
    active: boolean("active").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique("prompt_template_version_uq").on(t.videoModel, t.mode, t.version)],
);

// ─── Eval ───────────────────────────────────────────────────────────────────

export type EvalTarget = { modelKey: string; templateVersion: number };

export const evalRun = pgTable("eval_run", {
  id: id(),
  name: text("name").notNull(),
  baseSpec: jsonb("base_spec").$type<VideoSpec>().notNull(),
  targets: jsonb("targets").$type<EvalTarget[]>().notNull(),
  estimatedCostUsd: usd("estimated_cost_usd"),
  costCapUsd: usd("cost_cap_usd"),
  status: evalRunStatus("status").notNull().default("draft"),
  /** Makes launching idempotent: a retried launch reuses the same key. */
  launchKey: text("launch_key").unique(),
  launchedAt: timestamp("launched_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const evalCase = pgTable("eval_case", {
  id: id(),
  evalRunId: uuid("eval_run_id")
    .notNull()
    .references(() => evalRun.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id")
    .notNull()
    .references(() => property.id),
  startAssetId: uuid("start_asset_id")
    .notNull()
    .references(() => asset.id),
  endAssetId: uuid("end_asset_id").references(() => asset.id),
});

// ─── Jobs ───────────────────────────────────────────────────────────────────

export const videoJob = pgTable(
  "video_job",
  {
    id: id(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => property.id),
    startAssetId: uuid("start_asset_id")
      .notNull()
      .references(() => asset.id),
    endAssetId: uuid("end_asset_id").references(() => asset.id),
    evalCaseId: uuid("eval_case_id").references(() => evalCase.id, { onDelete: "set null" }),

    spec: jsonb("spec").$type<VideoSpec>().notNull(),
    userIntent: text("user_intent"),
    imageAnalysisId: uuid("image_analysis_id").references(() => imageAnalysis.id),
    promptTemplateId: uuid("prompt_template_id").references(() => promptTemplate.id),
    compiledPrompt: text("compiled_prompt").notNull(),
    negativePrompt: text("negative_prompt"),

    provider: text("provider").notNull(),
    modelKey: text("model_key").notNull(),
    /** Kept for the brief's column name: the provider endpoint used. */
    model: text("model").notNull(),
    durationRequestedS: integer("duration_requested_s").notNull(),
    durationTargetS: integer("duration_target_s").notNull(),
    aspectRatio: text("aspect_ratio").notNull().default("16:9"),
    firstFrameOnly: boolean("first_frame_only").notNull().default(false),
    seed: integer("seed"),
    params: jsonb("params").$type<Record<string, unknown>>().notNull(),

    status: jobStatus("status").notNull().default("queued"),
    providerRequestId: text("provider_request_id"),
    /** Sent to the provider so a retried submit never creates two jobs. */
    idempotencyKey: text("idempotency_key").notNull().unique(),
    rawOutputPath: text("raw_output_path"),
    outputPath: text("output_path"),
    costUsd: usd("cost_usd"),
    /** True when cost_usd comes from our estimate, not the provider. */
    costEstimated: boolean("cost_estimated").notNull().default(true),
    durationS: numeric("duration_s", { precision: 6, scale: 2, mode: "number" }),
    latencyMs: integer("latency_ms"),
    error: text("error"),

    // Worker bookkeeping
    attempts: integer("attempts").notNull().default(0),
    nextPollAt: timestamp("next_poll_at", { withTimezone: true }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),

    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("video_job_status_idx").on(t.status, t.nextPollAt),
    index("video_job_eval_case_idx").on(t.evalCaseId),
    unique("video_job_provider_request_uq").on(t.provider, t.providerRequestId),
  ],
);

// ─── Raters & ratings ───────────────────────────────────────────────────────

export const evalRater = pgTable("eval_rater", {
  id: id(),
  evalRunId: uuid("eval_run_id")
    .notNull()
    .references(() => evalRun.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** Persisted random A/B/C/D order per rater and case (array of video_job ids). */
export const evalPresentation = pgTable(
  "eval_presentation",
  {
    raterId: uuid("rater_id")
      .notNull()
      .references(() => evalRater.id, { onDelete: "cascade" }),
    evalCaseId: uuid("eval_case_id")
      .notNull()
      .references(() => evalCase.id, { onDelete: "cascade" }),
    order: jsonb("order").$type<string[]>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.raterId, t.evalCaseId] })],
);

export type RatingScores = {
  geometry: number;
  fidelity: number;
  transition: number | null;
  camera: number;
  publishable: boolean;
};

export const evalRating = pgTable(
  "eval_rating",
  {
    id: id(),
    videoJobId: uuid("video_job_id")
      .notNull()
      .references(() => videoJob.id, { onDelete: "cascade" }),
    raterId: uuid("rater_id")
      .notNull()
      .references(() => evalRater.id, { onDelete: "cascade" }),
    scores: jsonb("scores").$type<RatingScores>().notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("eval_rating_job_rater_uq").on(t.videoJobId, t.raterId)],
);

// ─── Settings (single row) ──────────────────────────────────────────────────

export const settings = pgTable(
  "settings",
  {
    id: integer("id").primaryKey().default(1),
    defaultModelKey: text("default_model_key"),
    defaultTemplateVersion: integer("default_template_version"),
    capRunUsd: usd("cap_run_usd").notNull().default(50),
    capMonthUsd: usd("cap_month_usd").notNull().default(150),
    capJobUsd: usd("cap_job_usd").notNull().default(5),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("settings_single_row", sql`${t.id} = 1`)],
);

// ─── Music (unused in V1) ───────────────────────────────────────────────────

export const musicTrack = pgTable("music_track", {
  id: id(),
  title: text("title").notNull(),
  mood: text("mood"),
  bpm: integer("bpm"),
  durationS: integer("duration_s"),
  storagePath: text("storage_path").notNull(),
  sourceUrl: text("source_url"),
  license: text("license"),
  downloadedAt: timestamp("downloaded_at", { withTimezone: true }),
});
