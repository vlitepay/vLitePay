import { PUBLIC_ICON_PATHS } from "@/lib/publicIcons";

/**
 * Starts fetching every /public icon (tokens, chain logos, Transfer hub art, brand mark) together with the
 * app shell, so sheets and screens that mount them later (Send, Swap, Other chains, Transfer hub, …) find
 * them already in the browser cache instead of fetching on first paint. Renders only <link rel="preload">.
 */
export function PublicIconPreload() {
  return (
    <>
      {PUBLIC_ICON_PATHS.map((href) => (
        <link key={href} rel="preload" as="image" href={href} />
      ))}
    </>
  );
}
