import { HeadContent, createRootRoute, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppLayout } from "../AppLayout.js";
import { Preferences } from "@ui-sdk/react/preferences";
import { getPageHints } from "../shared/modules/access/useCases/getPageHints/getPageHints.controller.js";
import { rememberedSizesScript } from "../shared/rememberedSizes/rememberedSizes.js";
import { colorScheme, themeInitScript } from "../shared/theme/theme.js";
import "@ui-sdk/core/web.css";
import "../style.css";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { title: "Prumod | Perfil da empresa" },
    ],
  }),
  // Read once, for the first HTML: signing in and out both load the page again.
  loader: () => getPageHints(),
  staleTime: Number.POSITIVE_INFINITY,
  component: AppLayout,
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-PT">
      <head>
        {/* First in <head>, so data-color-scheme is set before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: rememberedSizesScript }} />
        <HeadContent />
      </head>
      <body>
        <Preferences preferences={[colorScheme]}>{children}</Preferences>
        <Scripts />
      </body>
    </html>
  );
}
