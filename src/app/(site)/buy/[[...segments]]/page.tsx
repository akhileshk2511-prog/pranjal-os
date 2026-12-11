import type { Metadata } from 'next';
import { curatedSegments } from '@/components/site/search/resolve';
import { SearchPage, searchMetadata } from '@/components/site/search/search-page';

export async function generateStaticParams() {
  return curatedSegments('buy');
}

export async function generateMetadata(props: PageProps<'/buy/[[...segments]]'>): Promise<Metadata> {
  return searchMetadata('buy', props.params);
}

export default function Page(props: PageProps<'/buy/[[...segments]]'>) {
  return <SearchPage purpose="buy" params={props.params} searchParams={props.searchParams} />;
}
