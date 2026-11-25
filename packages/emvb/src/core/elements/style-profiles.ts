import type { StyleProfile } from "../schema/descriptors.ts";

export const TEXT_STYLE: StyleProfile = {
  sections: [
    "spacing",
    "size",
    "position",
    "typography",
    "background",
    "border",
    "effects",
    "advanced",
  ],
  defaultOpen: "typography",
};

export const CONTAINER_STYLE: StyleProfile = {
  sections: ["layout", ...TEXT_STYLE.sections],
  defaultOpen: "layout",
};

export const BUTTON_STYLE: StyleProfile = {
  sections: CONTAINER_STYLE.sections,
  defaultOpen: "background",
};

export const FIELD_STYLE: StyleProfile = {
  sections: CONTAINER_STYLE.sections,
  defaultOpen: "typography",
};

export const CHOICE_STYLE: StyleProfile = {
  sections: ["layout", "spacing", "size", "position", "typography", "effects", "advanced"],
  defaultOpen: "typography",
};

export const MEDIA_STYLE: StyleProfile = {
  sections: ["spacing", "size", "position", "border", "effects", "advanced"],
  defaultOpen: "size",
};
