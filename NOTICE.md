# Notice

Herbarium is licensed under the Apache License 2.0 (see LICENSE).

## Data in `apps/herbarium/public/catalog`

- Plant names, families and occurrence ranks: GBIF (https://www.gbif.org), used under CC0 1.0 or CC BY 4.0 as published by the data publishers.
- Plant descriptions: text from Wikipedia (https://en.wikipedia.org and https://fi.wikipedia.org), licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Each plant card names the Wikipedia page the text came from. The trait notes and quotes are extracts of that text.
- Photographs: not stored in this repository. Each plant entry holds the address of its photographs on Wikimedia Commons, with the author, the licence and the source page. The app shows the credit under each photograph.

## Four sample photographs

`apps/herbarium/public/samples/` holds four photographs taken by the author, published under the Apache License 2.0 with the camera data removed.

## Software

The app uses open source packages (React, Next.js, Firebase JS SDK and others) under their own licences, listed in `pnpm-lock.yaml`.
