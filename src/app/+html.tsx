import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
return ( <html lang="en"> <head> <meta charSet="utf-8" /> <meta
       name="viewport"
       content="width=device-width, initial-scale=1, maximum-scale=1"
     /> <meta name="apple-mobile-web-app-capable" content="yes" /> <meta name="apple-mobile-web-app-title" content="FitTrack AI" /> <meta name="theme-color" content="#0B0D12" /> <link
       rel="apple-touch-icon"
       sizes="180x180"
       href="/apple-touch-icon.png"
     /> <ScrollViewStyleReset /> </head> <body>{children}</body> </html>
);
}
