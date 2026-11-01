import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"
        />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="apple-mobile-web-app-title" content="FitTrack AI" />
        <meta name="theme-color" content="#05060A" />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        />

        <ScrollViewStyleReset />

        {/* Dark canvas behind everything so there is never a white flash,
            and the glass can run edge-to-edge under the status bar. */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body { background-color: #05060A; }
              body { -webkit-font-smoothing: antialiased; -webkit-tap-highlight-color: transparent; }

              /* Slow drift of the ambient lights. Pure CSS so it runs on the
                 GPU compositor with no JavaScript per frame (keeps 120Hz
                 displays smooth for everything else). */
              @keyframes glass-drift-a {
                0%, 100% { transform: translate3d(-34px, 24px, 0); }
                50%      { transform: translate3d(34px, -24px, 0); }
              }
              @keyframes glass-drift-b {
                0%, 100% { transform: translate3d(-28px, 30px, 0); }
                50%      { transform: translate3d(28px, -30px, 0); }
              }
              [data-glass-drift="a"] { animation: glass-drift-a 15s ease-in-out infinite; will-change: transform; }
              [data-glass-drift="b"] { animation: glass-drift-b 19s ease-in-out infinite; will-change: transform; }
              @media (prefers-reduced-motion: reduce) {
                [data-glass-drift] { animation: none; }
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
