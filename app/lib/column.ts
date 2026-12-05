/**
 * The content column's width in CSS px — `--column-width` in globals.css, restated here because a
 * Cloudflare resize request is a number in a URL and cannot read a custom property. The gallery's
 * rows, a case study's prose images and the CV's gallery teaser all size their requests from it.
 * The two have to agree: change one and change the other.
 */
export const COLUMN_WIDTH = 600;
