import React from 'react'
import useBaseUrl from '@docusaurus/useBaseUrl'

// A screenshot with its caption, wrapped in one figure so the caption stays attached.
export default function Figure({ src, alt, caption }) {
  return (
    <figure className="doc-figure">
      <img className="console-shot" src={useBaseUrl(src)} alt={alt} loading="lazy" />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  )
}
