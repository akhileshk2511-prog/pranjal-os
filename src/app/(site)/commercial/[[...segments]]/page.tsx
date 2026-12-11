import type { Metadata } from 'next';
import { curatedSegments } from '@/components/site/search/resolve';
import { SearchPage, searchMetadata } from '@/components/site/search/search-page';

export async function generateStaticParams() {
  return curatedSegments('commercial');
}

export async function generateMetadata(props: PageProps<'/commercial/[[...segments]]'>): Promise<Metadata> {
  return searchMetadata('commercial', props.params);
}

export default function Page(props: PageProps<'/commercial/[[...segments]]'>) {
  return <SearchPage purpose="commercial" params={props.params} searchParams={props.searchParams} />;
}
