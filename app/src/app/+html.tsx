import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <ScrollViewStyleReset />
        <script
          defer
          src="https://cloud.umami.is/script.js"
          data-website-id="8e8f88b2-636c-458d-8a81-3b0819e5c26d"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
