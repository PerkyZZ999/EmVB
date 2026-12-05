/**
 * W-1170: the page route of an upgrade fixture site, `src/pages/v/[slug].astro`. It renders an
 * EmVB page inside the theme parts that apply to it (header, footer, popups, floats), as the
 * install guide's site layout does, with only APIs every 1.x release has.
 */
export const UPGRADE_ROUTE = `---
import { EmVBPage, resolveEmVBPage, resolveThemeParts, themeContextFrom } from "@perkyzz/emvb/astro";

const emvb = await resolveEmVBPage(Astro);
if (!emvb) return Astro.rewrite("/404");
const theme = await resolveThemeParts(
	Astro,
	themeContextFrom(Astro.url, {
		content: { collection: "emvb_pages", id: emvb.entry.data.id, slug: Astro.params.slug },
	}),
);
---

<html lang="en" dir={emvb.dir ?? theme.dir}>
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>EmVB page</title>
		{theme.css && <style set:html={theme.css} />}
	</head>
	<body>
		{theme.header && <Fragment set:html={theme.header.html} />}
		<main><EmVBPage page={emvb} /></main>
		{theme.footer && <Fragment set:html={theme.footer.html} />}
		{theme.popups.map((popup) => <Fragment set:html={popup.html} />)}
		{theme.floats.map((float) => <Fragment set:html={float.html} />)}
	</body>
</html>
`;
