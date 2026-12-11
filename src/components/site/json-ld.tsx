import { jsonLdString, type JsonLdObject } from '@/modules/site/seo';

/** Renders one or more JSON-LD blocks. Server component, no client JS. */
export function JsonLd({ data }: { data: JsonLdObject | JsonLdObject[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
