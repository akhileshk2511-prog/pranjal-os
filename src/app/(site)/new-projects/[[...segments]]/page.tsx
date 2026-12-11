import type { Metadata } from 'next';
import { curatedSegments } from '@/components/site/search/resolve';
import { SearchPage, searchMetadata } from '@/components/site/search/search-page';

export async function generateStaticParams() {
  return curatedSegments('new-projects');
}

export async function generateMetadata(props: PageProps<'/new-projects/[[...segments]]'>): Promise<Metadata> {
  return searchMetadata('new-projects', props.params);
}

export default function Page(props: PageProps<'/new-projects/[[...segments]]'>) {
  return <SearchPage purpose="new-projects" params={props.params} searchParams={props.searchParams} />;
}
