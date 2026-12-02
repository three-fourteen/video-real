import type { VideoMode } from "@/server/spec/types";

/**
 * Version 1 templates, seeded once per (model, mode). Later versions are
 * created from /admin/templates and never overwrite these.
 * Placeholders: {{room}} {{camera}} {{keep}} {{lighting}} {{transition}}.
 */
type Defaults = Record<VideoMode, { template: string; negativePrompt?: string; notes: string }>;

const VEO: Defaults = {
  recorrido: {
    template:
      "A cinematic real-estate video of a {{room}} in {{lighting}}. {{camera}} {{transition}} {{keep}} Realistic proportions, straight vertical lines, crisp architectural detail.",
    notes: "Veo: descripción narrativa y cinematográfica.",
  },
  antes_despues: {
    template:
      "A real-estate before-and-after video of a {{room}} in {{lighting}}. {{camera}} {{transition}} {{keep}} The architecture, walls, windows and floor never move or change shape.",
    notes: "Veo: narrativa; la arquitectura se fija explícitamente.",
  },
  todo_virtual: {
    template:
      "A photorealistic virtual tour of a newly designed {{room}} in {{lighting}}. {{camera}} {{transition}} {{keep}} Realistic materials, straight vertical lines.",
    notes: "Veo: visualización interior fotorrealista.",
  },
};

const KLING: Defaults = {
  recorrido: {
    template: "{{room}}, real-estate interior, {{lighting}}. {{camera}} {{transition}} {{keep}} Stable geometry, realistic scale.",
    notes: "Kling: sujeto primero, frases cortas.",
  },
  antes_despues: {
    template: "{{room}}, real-estate interior, {{lighting}}. {{camera}} {{transition}} {{keep}} Walls, windows and floor stay fixed.",
    notes: "Kling: sujeto primero; estructura fija.",
  },
  todo_virtual: {
    template: "{{room}}, newly designed interior, photorealistic, {{lighting}}. {{camera}} {{transition}} {{keep}} Stable geometry.",
    notes: "Kling: render fotorrealista.",
  },
};

const SEEDANCE: Defaults = {
  recorrido: {
    template: "Shot: {{camera}} Scene: a {{room}} in a home for sale, {{lighting}}. {{transition}} {{keep}} Style: realistic real-estate video.",
    negativePrompt: "fast motion, shaky camera",
    notes: "Seedance: formato de plano, cámara primero.",
  },
  antes_despues: {
    template: "Shot: {{camera}} Scene: a {{room}} in a home for sale, {{lighting}}. {{transition}} {{keep}} The room's structure never changes. Style: realistic real-estate video.",
    negativePrompt: "fast motion, shaky camera",
    notes: "Seedance: formato de plano; estructura fija.",
  },
  todo_virtual: {
    template: "Shot: {{camera}} Scene: a newly designed {{room}}, {{lighting}}. {{transition}} {{keep}} Style: photorealistic interior visualisation.",
    negativePrompt: "fast motion, shaky camera",
    notes: "Seedance: visualización fotorrealista.",
  },
};

const WAN: Defaults = {
  recorrido: {
    template: "Real-estate video, {{room}}, {{lighting}}. {{camera}} {{transition}} {{keep}}",
    notes: "Wan: compacto y literal.",
  },
  antes_despues: {
    template: "Real-estate video, {{room}}, {{lighting}}. {{camera}} {{transition}} {{keep}} Same walls, windows and floor throughout.",
    notes: "Wan: compacto; sin imagen final, la transformación va en texto.",
  },
  todo_virtual: {
    template: "Photorealistic interior visualisation, newly designed {{room}}, {{lighting}}. {{camera}} {{transition}} {{keep}}",
    notes: "Wan: compacto.",
  },
};

export const DEFAULT_TEMPLATES: Record<string, Defaults> = {
  "veo31-fast": VEO,
  kling40: KLING,
  seedance25: SEEDANCE,
  wan27: WAN,
  mock: VEO,
};
