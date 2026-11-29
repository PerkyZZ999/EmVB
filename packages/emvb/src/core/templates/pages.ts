/** W-1068: whole-page starter templates, each a list of starter sections in order.
 * W-1134: no footer section; the site's Footer theme part already sits under the page. */
export type PageTemplate = {
  id: string;
  name: string;
  description: string;
  sections: readonly string[];
};

export const PAGE_TEMPLATES: readonly PageTemplate[] = [
  {
    id: "landing",
    name: "Landing page",
    description: "Hero, features, numbers, quotes, pricing, questions and a call to action.",
    sections: ["hero", "features", "stats", "testimonials", "pricing", "faq", "cta"],
  },
  {
    id: "about",
    name: "About page",
    description: "An introduction, numbers, the team, quotes and a call to action.",
    sections: ["intro", "stats", "team", "testimonials", "cta"],
  },
  {
    id: "contact",
    name: "Contact page",
    description: "An introduction, contact details and questions.",
    sections: ["intro", "contact", "faq"],
  },
];
