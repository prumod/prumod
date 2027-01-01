const publicOrigin = "https://prumod.eu";
const previewImage = `${publicOrigin}/og-image.png`;

type PublicPageMetadata = {
  title: string;
  description: string;
  path: string;
};

export function publicPageHead({ title, description, path }: PublicPageMetadata) {
  const canonical = `${publicOrigin}${path}`;

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Prumod" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonical },
      { property: "og:image", content: previewImage },
      { property: "og:image:alt", content: "Prumod" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: previewImage },
    ],
    links: [{ rel: "canonical", href: canonical }],
  };
}
