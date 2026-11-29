/** Where this project's documentation is published, so the console links out to one host.
 *
 * Docusaurus runs with `trailingSlash: true`, so a page URL ends in a slash and an
 * anchor is appended to that.
 */
export const DOCS = 'https://mathewmusango.github.io/emuplane/docs'

export const docUrl = (path: string) => `${DOCS}/${path.replace(/^\/+|\/+$/g, '')}/`
