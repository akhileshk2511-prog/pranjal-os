import type { Metadata } from 'next';
import { curatedSegments } from '@/components/site/search/resolve';
import { SearchPage, searchMetadata } from '@/components/site/search/search-page';

export async function generateStaticParams() {
  return curatedSegments('rent');
}

export async function generateMetadata(props: PageProps<'/rent/[[...segments]]'>): Promise<Metadata> {
  return searchMetadata('rent', props.params);
}

export default function Page(props: PageProps<'/rent/[[...segments]]'>) {
  return <SearchPage purpose="rent" params={props.params} searchParams={props.searchParams} />;
}
