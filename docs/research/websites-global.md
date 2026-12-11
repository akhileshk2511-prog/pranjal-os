# Phase 0 Website Research: Global Group

Project: Pranjal OS (public SEO listings site + CMS + property management + CRM) for Pranjal Properties, Andheri West, Mumbai.
Scope: 14 global real-estate portals and brokerages. Research date: 11 Dec 2026.

## Method and confidence

- Tools: web fetch (page converted to text) and web search. Direct HTML download was blocked by the sandbox network policy, and the fetch tool strips `<script>` blocks, so **JSON-LD could not be read directly on any site**. Schema columns therefore come from public scraper documentation, SEO write-ups and well-known patterns, and are marked accordingly.
- Blocked or empty: realestate.com.au (robots disallow), Sotheby's International Realty (robots unreachable), Property Finder search results page (empty render), Zillow and Redfin (only shell text or link lists returned), Realtor.com (not attempted after network block; known pattern only).
- Confidence labels used in every section:
  - **Observed**: seen in a fetched page during this research.
  - **Secondary**: from the company's own blog/help/partner pages or trade press found via search.
  - **Known pattern**: widely documented or long-standing behaviour, not re-verified this session. Treat as a hypothesis to check in a browser before building.
- No logins, forms or contact actions were used. Text from the sites is paraphrased; only short labels are quoted.

## Summary table

| Site | Strongest pattern to learn from | URL pattern example | Schema seen | Confidence |
|---|---|---|---|---|
| Zillow (US) | Map-first search with instant results, Zestimate valuation as a seller lead magnet, sticky mobile bottom bar (Search, Updates, Favorites, Inbox) | `/homes/for_sale/{city}-{state}/`, `/homedetails/{address-slug}/{zpid}_zpid/` | Known pattern: residence type (e.g. SingleFamilyResidence/Apartment) with address, geo, floorSize; Event for open houses | Observed (nav, footer, mobile bar), Known pattern (search, LDP, schema) |
| Redfin (US) | Programmatic city/neighbourhood landing pages that rank for "{city} homes for sale"; huge footer link farms by city and rental type | `/city/{id}/{ST}/{City}`, `/neighborhood/{id}/{ST}/{City}/{Name}`, `/{ST}/{City}/{address}/home/{id}` | Known pattern: residence type + Offer, BreadcrumbList | Observed (link blocks), Secondary (ranking study), Known pattern |
| Compass (US) | Omni-search box accepting city, neighbourhood, address, school, ZIP, agent, MLS #; "exclusives / coming soon" scarcity tier | `/homes-for-sale/{city-state}/`, `/agents/` | Not verified | Observed |
| Sotheby's International Realty | Luxury editorial tone, large photography, agent and office brand pages | `/eng/sales/{country/city}/...` (known) | Not verified | Known pattern |
| Coldwell Banker (US) | Tool-led home page: "Move Meter" area comparison, instant CB Estimate, seller programmes | `/city/{st}/{city}` (known) | Not verified | Observed (home), Known pattern |
| Realtor.com (US) | Rich LDP risk/context modules (flood, noise, schools), monthly-payment breakdown | `/realestateandhomes-search/{City}_{ST}`, `/realestateandhomes-detail/{address}_M{id}` | Known pattern: residence type, BreadcrumbList | Known pattern |
| Rightmove (UK) | Structured "material information" block on every listing (tenure, council tax, parking, garden, utilities, broadband, accessibility) plus Stations/Schools tabs | `/properties/{id}`, `/property-for-sale/{Location}.html` | None visible in text; OG/Twitter only | Observed |
| Zoopla (UK) | Search results packed with badges ("Reduced £x (y%)", "Just added", "Back to market") and SEO link blocks (by type, by feature, nearby areas) | `/for-sale/property/{area}/`, `/for-sale/details/{id}/`, `?pn=N` | None visible; canonical + robots meta | Observed |
| Savills (UK, global) | Research hub as authority/trust engine; separate search subdomain; "Book a valuation" persistent CTA | `search.savills.com/list/property-for-sale/{country}/{region}/{city}/{postcode}` | Not verified | Observed |
| Knight Frank (global) | Brand stats strip (years, offices, experts), flagship research reports, country selector (India links to knightfrank.co.in) | `/properties/residential/for-sale/{country-city}/all-types/all-beds`, `/research/reports/{slug}` | Not verified | Observed |
| Property Finder (UAE) | "Verified" listing badge with document checks that ranks higher; transactions data tab; community cards with ratings; mortgage pre-approval on home | `/en/rent/dubai/apartments-for-rent.html`, `/en/new-projects/{developer}/{project}`, `/en/ltp/{long-tail-slug}` | Not verified | Observed (home), Secondary (verification) |
| Bayut (UAE) | Freshness and trust signals on cards ("authenticity validated on {date}", "agent last visited on {date}"), TruBroker agent badges, building guides and area guides with deep internal linking | `/for-sale/apartments/dubai/`, `/property/details-{id}.html`, `/area-guides/{area}/`, `/buildings/{building}/` | Not visible in text (visible breadcrumb trail on LDP and area guides) | Observed |
| Domain (AU) | Breadcrumb-rich LDP (Sale > State > Suburb > Type > Beds > Address), inspection times, school catchments, street profile and suburb insights inside the listing, property FAQs | `/{address-suburb-state-postcode-id}`, `/sale/{suburb-state-postcode}/`, `/suburb-profile/` | None visible; og:type "product" | Observed |
| realestate.com.au (AU) | Large hero imagery, "Tour the property" image tour, AI feature highlighting in full-screen viewer, Neighbourhoods editorial pages | `/buy/in-{suburb},+{state}+{postcode}/list-1`, `/property-{type}-{state}-{suburb}-{id}` | Not verified | Secondary (trade press), Known pattern |

---

## 1. Zillow (zillow.com)

- **IA / top nav (Observed):** Buy, Rent, Sell, Get a mortgage, Find an agent, Manage rentals, Advertise, Get help; Sign in / Join. Sub-menus under most items. Footer: market links, company, sister brands (Trulia, StreetEasy, HotPads), Fair Housing notices, "Do Not Sell" privacy link, app badges.
- **Home hero (Observed):** One-line promise covering rentals, homes, agents and loans, single search box over a big photo. Below: personalised recommendations explainer.
- **Search UX (Known pattern):** Split map + list, map is primary on desktop; draw-on-map; filters for price, beds/baths, home type, then a "More" drawer (size, lot, year built, keywords, days on site, open house, 3D tour). Sort by homes for you, newest, price, size. Save search with instant/daily email and push alerts.
- **Listing card (Known pattern):** Photo carousel, price, beds/baths/sqft, address, status pills ("New", "Open house", "Price cut"), brokerage attribution line, heart (save).
- **Listing detail (Known pattern):** Full-screen modal LDP over the search map (keeps context); photo grid + 3D tour; facts and features accordion; Zestimate and Rent Zestimate; price and tax history tables; monthly payment estimator (principal, interest, tax, insurance, HOA); schools with ratings; neighbourhood map; "Request a tour" and "Contact agent" sticky CTA; similar homes and nearby homes carousels.
- **Lead capture:** "Request a tour" with date picker, contact agent form, Zestimate claim-your-home for owners, mortgage pre-qualification.
- **Trust signals:** Data freshness ("time on Zillow", views/saves counts), licensing disclosures, Fair Housing statements.
- **Area guides:** City/ZIP market overview pages with home value index charts.
- **Mobile (Observed):** Fixed bottom bar with Search, Updates, Favorites, Plan, Inbox. App push heavily.
- **Page speed impression:** Heavy JS app; fast perceived search via client-side map, slower first load.
- **SEO:** `/homes/for_sale/{city}-{state}/`, `/homedetails/{address-slug}/{zpid}_zpid/` (ID at end, address slug for keywords). Schema: Known pattern of residence type JSON-LD on LDP (address, geo, floorSize, rooms) plus Event for open houses.
- **Copy:** Modal LDP over the map on desktop; payment breakdown widget; mobile bottom tab bar; "time on site" and price history.
- **Avoid:** Automated valuations without local data (Zestimate accuracy criticism); ad-heavy LDP sidebars.

## 2. Redfin (redfin.com)

- **IA / top nav (Known pattern):** Buy, Rent, Sell, Mortgage, Real Estate Agents, Feed. Fetch returned only footer link blocks.
- **Home hero (Known pattern):** Search box with Buy/Rent/Sell/Redfin Estimate tabs.
- **Search UX (Known pattern):** Map + list, polygon draw, filters (price, beds, baths, home type, then "All filters" drawer with dozens of fields), sort by recommended/newest/price/sqft, "Save search" with near-instant alerts (a core Redfin promise: alerts faster than competitors).
- **Listing card (Known pattern):** Photo carousel, price, beds/baths/sqft, address, "Redfin Estimate", "Hot home" / "Listed by Redfin" badges, favourite and X (hide) buttons.
- **Listing detail (Known pattern):** Gallery with photo count, key details row, "Schedule tour" calendar strip (pick a day inline), Redfin Estimate, sale and tax history, payment calculator, schools, Walk Score/Transit Score/Bike Score, climate risk, market competition score, nearby similar homes, recently sold nearby.
- **Lead capture:** Tour scheduling directly on LDP (date chips), "Ask a question", home value estimate.
- **Trust signals:** Agent reviews and deal counts, brokerage transparency.
- **Area guides:** City and neighbourhood pages with median price, days on market, competitiveness score, listings grid.
- **Mobile:** App-first; responsive web keeps map toggle as a floating button.
- **Page speed:** Generally quick server-rendered landing pages.
- **SEO (Observed + Secondary):** Home page footer is a giant link farm: "{City} real estate", "{State} homes for sale", "{City} apartments for rent", "{City} houses for rent", plus street addresses. A Sept 2026 sample of 64 US city queries found Redfin city pages in the top 10 for all of them (Secondary). URLs: `/city/{id}/{ST}/{City}`, `/neighborhood/{id}/{ST}/{City}/{Name}`, `/{ST}/{City}/{address}/home/{id}`. Schema: Known pattern of residence type plus Offer and BreadcrumbList.
- **Copy:** Inline tour date chips on LDP; city and neighbourhood landing pages with market stats; "{locality} {type} for rent" link matrices in footer.
- **Avoid:** Numeric IDs in the middle of location URLs (`/city/30749/...`) make URLs harder to read; we can use clean slugs.

## 3. Compass (compass.com)

- **IA / top nav (Observed):** Buy, Rent, Sell, Compass Exclusives (See It First, Private Exclusives, Coming Soon, Compass Listings), New Development, Agents.
- **Home hero (Observed):** "See It First" positioning, Buy/Rent/Sell toggle, one omni-search.
- **Search UX (Observed + Known pattern):** Search placeholder accepts city, neighbourhood, address, school, ZIP, agent, MLS number. Results: list/map split, saved searches, collections shared with your agent (collaborative boards).
- **Listing card (Known pattern):** Clean, large photo, price, beds/baths/sqft, address, "Compass Exclusive"/"Coming Soon" tag.
- **Listing detail (Known pattern):** Minimal white layout, large gallery, key facts, description, building info for condos, agent card with photo and direct contact, "Schedule a tour".
- **Lead capture (Observed):** Mortgage pre-approval CTA (partner), seller "Concierge" programme (fronting renovation costs), Find an Agent.
- **Trust signals (Observed):** Long brokerage licensing notice, state disclosures, scam avoidance page, Equal Housing statement.
- **Area guides (Observed):** Neighbourhood guides for NYC, Hamptons, South Florida, Boston, SoCal, DC area.
- **SEO (Observed):** `/homes-for-sale/{city-state}/` e.g. `/homes-for-sale/manhattan-ny/`; popular-city and state market link blocks; sitemap linked from home.
- **Copy:** Omni-search that also finds agents and buildings; "Coming soon / off-market" tier as a reason to register; "Scam avoidance" trust page.
- **Avoid:** Gating too many exclusives behind sign-up.

## 4. Sotheby's International Realty (sothebysrealty.com)

- **Fetch status:** Blocked (robots unreachable). All rows Known pattern.
- **IA:** Buy, Sell, Rent, Agents, Offices, Explore/Editorial, Developments; language and currency switcher.
- **Home hero:** Full-bleed luxury photography or video, minimal search, editorial headlines.
- **Search UX:** Location search, price in selected currency, lifestyle filters (waterfront, golf, ski), grid-first results with map toggle.
- **Listing card:** Very large photo, price, location, minimal facts; "Price upon request" common.
- **Listing detail:** Cinematic gallery and video, long editorial description, features list, agent and office card with photo, email/call, "similar luxury properties".
- **Lead capture:** Agent contact form, newsletter/magazine signup.
- **Trust signals:** Auction-house heritage brand, global network numbers.
- **Area guides:** Lifestyle editorial ("Extraordinary Living" style articles) rather than data.
- **SEO:** Location-based paths with language prefix (`/eng/...`).
- **Copy:** Premium visual tone for Pranjal's luxury/new-project segment; "Price on request" handling.
- **Avoid:** Thin data on LDPs; luxury-only tone would alienate rental clients.

## 5. Coldwell Banker (coldwellbanker.com)

- **IA (Known pattern):** Buy, Sell, Rent, Find an Agent, Offices, Blog/Resources.
- **Home hero (Observed):** Headline about the next home, with a "Move Meter" tool (compare places by affordability, prices) rather than a plain search box.
- **Sections (Observed):** Seller assurance programme, auctions promo, instant "CB Estimate" home valuation (with not-an-appraisal disclaimer), Find an Agent with Connect button.
- **Search / LDP (Known pattern):** Standard map + list; LDP with gallery, facts, mortgage calculator, agent card, schedule showing.
- **Lead capture:** Valuation tool and agent connect forms are the main capture points.
- **Trust signals:** 100+ year brand heritage, franchise office pages.
- **SEO (Known pattern):** City pages and agent/office profile pages per franchise.
- **Copy:** An area comparison tool ("which suburb fits my budget") as a lead magnet; valuation disclaimer wording.
- **Avoid:** Hero without a search box: a broker site visitor usually wants to search immediately.

## 6. Realtor.com (US)

- **Fetch status:** Not fetched (network block). Known pattern.
- **IA:** Buy, Sell, Rent, Mortgage, Find Realtors, My Home, News & Insights.
- **Search UX:** Map + list, filters, "Price reduced", "Open house", "New construction" chips; saved searches.
- **Listing detail:** Gallery, monthly payment breakdown, property details, neighbourhood (schools, noise, flood and fire risk via partners), price and tax history, "Contact agent" and "Schedule tour".
- **Trust:** Data sourced from MLSs, "listing updated X minutes ago" freshness indicator.
- **SEO:** `/realestateandhomes-search/{City}_{ST}` and `/realestateandhomes-detail/{address}_M{id}`; strong locality hub pages.
- **Copy:** "Updated X minutes ago" freshness; risk/context modules (for Mumbai: flooding/monsoon waterlogging notes, metro distance).
- **Avoid:** Overlong URLs with underscores.

## 7. Rightmove (UK)

- **IA / top nav (Observed):** Buy, Rent, House Prices, Mortgages, Find Agent, Commercial, Inspire, Overseas; My Rightmove.
- **Home hero (Observed):** Short brand line + tabs Buy, Rent, Sold, Classic, AI Search; single location box. Below: free agent valuation promo, guides, overseas, commercial, instant valuation, app.
- **Search UX (Known pattern):** Location first, then radius, price, beds, type, added-to-site window, "include under offer"; list with map view; save search with instant/daily alerts; draw-a-search.
- **Listing card (Known pattern):** Photo count, price + qualifier ("Offers over", "Guide price"), type and beds, address, agent logo, "Added/Reduced on {date}", Call/Email.
- **Listing detail (Observed):** Photo carousel (28 photos, 1 video) and floorplan; status label (SOLD STC) and price with qualifier glossary link and "Reduced on {date}"; key facts row (type, beds, baths, size in sq ft and sq m, tenure); key features bullets; long description with room dimensions; **material information block** (council tax band, parking, garden, accessibility, EPC, utilities/rights/restrictions, broadband); map with Street View and tabs for My places, Stations, Schools plus commute time; Mortgage in Principle (bank partner) and rental yield calculator; agent card (branding, address, Call, Email, Request details, More from this agent); "Recently sold and under offer nearby".
- **Lead capture:** Request details, free valuation, Mortgage in Principle.
- **Trust signals:** Material information standards (driven by UK trading-standards guidance), "Report listing", agent branding.
- **Area guides:** House Prices section (sold prices by area), Inspire content.
- **SEO (Observed):** `/properties/{id}` for LDP; search pages `/property-for-sale/{Location}.html`; footer location matrix. No JSON-LD visible in text; Open Graph/Twitter only.
- **Copy:** Material information block (map to Mumbai: carpet area, RERA number, OC/CC status, maintenance per month, parking type, floor/total floors, facing, water supply, power backup, society name, age); price qualifier; "Reduced on {date}"; stations tab (local train/metro).
- **Avoid:** No breadcrumbs on LDP (lost internal linking and BreadcrumbList).

## 8. Zoopla (UK)

- **IA / top nav (Observed):** Buy, Rent, House prices, Find agents, New homes, Agent valuation; My Home.
- **Home hero (Observed):** "Just ask Zoopla" label with a buy/rent/house-price promise; For sale / To rent tabs. Sections: "Discover towns and cities" grouped by city, coast, rural, popular; app; valuation; affordability calculator; travel time search; news and price index.
- **Search UX (Observed):** Radius (this area only to 40 miles), beds, price, type, Filters drawer, Save. Sort: Recommended, Most recent, Highest/Lowest price, **Most reduced**. Map view on a separate URL plus "Draw your search". Save search, create email alert.
- **Listing card (Observed):** Image carousel, price with "See monthly cost", qualifiers (Guide price, Fixed price, From), beds/baths/receptions/sq ft, address, snippet, "Listed on" date, tenure. Badges: Property of the week, Premium, Just added, New home, **Reduced £x (y%)**, Back to market, Available now, Close to Tube Station, En suite, Balcony. Call/Email + agent logo.
- **Listing detail (Observed):** Gallery tabs (photos 1/17, virtual tour, floor plan, map, street view), Share/Save; price + monthly cost; key facts heading in the form "{beds} bed {type} for sale {street}, {area} {postcode}"; feature bullets; description; "More information" block (tenure with years left, service charge, council tax, ground rent, EV charging, EPC); stamp duty calculator; borrowing calculator with bank partner; agent card (View agent properties, Call, Email).
- **SEO (Observed):** `/for-sale/property/{area}/`, LDP `/for-sale/details/{id}/`, pagination `?pn=N`, canonical + robots index,follow. H1 "Properties for sale in {area}". SEO link blocks: by bedrooms, by property type, nearby areas, by feature (gardens, parking, en suite), related searches. Breadcrumb "Zoopla / For sale".
- **Copy:** Descriptive H1 / title formula for LDPs; feature-based landing pages ("flats with parking in Andheri West"); "Most reduced" sort; card badges; monthly cost link on every price.
- **Avoid:** Header showing "0 results" while H1 claims 50000+ (inconsistent counts hurt trust).

## 9. Savills (UK, global)

- **IA / top nav (Observed):** Find a property, Market your property, Find a service, Why Savills, Insight and Opinion, Contact us; Book a valuation; My Account.
- **Home hero (Observed):** Testimonial-led banner and tiled value blocks (research, progress, valuation CTA, services, "How can we help?").
- **Search (Observed):** Property search lives on a separate subdomain (`search.savills.com`) with deep location paths.
- **Research (Observed):** Insight and Opinion hub: research reports by sector, indices, blog, news, podcasts.
- **Offices (Observed):** Find your nearest office, people search.
- **Trust signals:** Research authority, regulatory statement, fees and charges page, client money protection.
- **SEO (Observed):** `search.savills.com/list/property-for-sale/england/london/london/ec3n`; research at `/research_articles/{id}/{id}`. Subdomain split is a known SEO weakness.
- **Copy:** Published fees and charges page (transparent brokerage for Pranjal: rental brokerage = 1 month etc.); market reports as authority content; "Book a valuation" persistent CTA.
- **Avoid:** Property search on a separate subdomain; numeric-only research URLs.

## 10. Knight Frank (global)

- **IA / top nav (Observed):** Newsroom, Careers, About us, Sign in, "Book a consultation" button.
- **Home hero (Observed):** Find a property panel with residential and commercial entry points and featured cities; stats strip (130 years, 650+ offices, 21,000+ experts); country selector ("Find us where you are"); India links to knightfrank.co.in.
- **Sections (Observed):** Property solutions (capital markets, private office, prime residential, valuation), The View content hub, flagship reports (The Wealth Report etc.), enquiry form with privacy notice.
- **SEO (Observed):** Faceted path URLs `/properties/residential/for-sale/{country-city}/all-types/all-beds`; research `/research/reports/{slug}`; offices `/offices/`.
- **Copy:** Numeric trust strip (years in business, deals closed, families housed); "Book a consultation" CTA for commercial/new-project buyers; branded annual report (e.g. a yearly "Andheri West Market Report").
- **Avoid:** No search box on the global home; facet values like `all-types/all-beds` create near-duplicate URLs unless canonicalised.

## 11. Property Finder (UAE)

- **IA / top nav (Observed):** Buy, Rent, New projects; second row Sell your property, Get a mortgage, Find agents, Transactions; Tools and insights menu: mortgage, rent vs buy, affordability calculators, community guides, tower/compound guides, blog.
- **Home hero (Observed):** "Your home search starts here"; tabs Rent, Buy, Sell, New projects, Transactions, Agents; filters Property type, Beds and Baths, Price, Amenities, Residential/Commercial toggle.
- **Home sections (Observed):** List-your-property CTA, app, transactions browser (land department data, rented/sold), "Search by top communities" with category chips (Popular, Budget-friendly, Expats, Luxury) and cards with ratings and review counts, mortgage pre-approval form, new projects carousel by emirate, projects by developer, "Value Finder" beta, "Explore more" link matrix.
- **Search / cards (Known pattern + Secondary):** Map and list, sort, saved search alerts; cards with Verified badge, SuperAgent badge, photo count, price per year/month, beds/baths/sqft, location, Call, Email, WhatsApp.
- **Trust signals (Secondary):** Verified listings: a dedicated team checks documents for price, area and availability, and that the agent is authorised to market it; badge shown on listing; verified listings rank higher and the company claims about 4x enquiries vs average. SuperAgent status for responsive, accurate agents.
- **Area guides (Observed):** Community guides and tower/compound guides with ratings and reviews.
- **SEO (Observed):** `/en/rent/dubai/apartments-for-rent.html`, `/en/buy/properties-for-sale.html`, `/en/commercial-rent/dubai/warehouses-for-rent.html`, new projects `/en/new-projects/{developer}/{project}`, long-tail pages `/en/ltp/cheap-apartments-for-rent-in-dubai`; language prefix `/en/` (Arabic alternate).
- **Copy:** Separate commercial-rent URL tree (Pranjal does commercial lease); developer and project pages; long-tail landing pages ("cheap 1 BHK for rent in Andheri West"); verified-listing badge with document check; WhatsApp CTA; community ratings.
- **Avoid:** `.html` suffixes and query-ID community search (`?c=2&l=86`) as primary URLs.

## 12. Bayut (UAE)

- **IA / top nav (Observed):** Find my Agent, Sell My Property, TruEstimate, Transactions, New Projects, my-bayut; dropdowns for Market Intelligence (prices, trends), Guides (area guides, building guides), Floor Plans, Agent Portal; settings for language, currency, area unit.
- **Home hero (Observed):** "Real homes live here" + "Real data, real brokers, real properties"; looping video; tabs Properties, New Projects, Transactions, TruEstimate, Agents; filters Buy/Rent, location, Ready/Off-plan, type, beds and baths, price.
- **Search UX (Observed):** Purpose, location, completion status, type, beds/baths, More Filters, **"TruCheck listings first"** toggle, **"Properties with floor plans"** toggle, Save Search, "Alert me of new properties" block; Popular/List/Map view tabs; count "1 to 24 of 96,941".
- **Listing card (Observed):** Image, title, Off-plan/Ready, agent avatar with TruBroker label, price, type, beds, sqft, building + community, **"authenticity validated on {date}" / "agent last visited this property on {date}"**, handover date and payment plan (e.g. 70/30), agency logo, Email and Call.
- **Listing detail (Observed):** Breadcrumb Home > Apartments for sale in Dubai > community > building; 15-photo gallery, "Request video"; title, price, address; facts (beds, baths, sqft, type, purpose, furnishing, completion, handover, reference, added and last-updated dates); TruCheck date and "Validated information" ticks per section; amenities summary + grouped list (Features, Building, Health and Fitness, Recreation and Family, Misc.); description; map; nearby links; mortgage calculator; agent card with Quality Lister / Responsive Broker / TruBroker badges, agency "View all properties"; Email, Call, Save, Share, Report; similar transactions; recommended; Regulatory Information block.
- **Area guides (Observed):** `/area-guides/business-bay/`: in-page table of contents, Highlights, Community overview, Properties, Rental and sales trends, ROI, Popular buildings, Floor plans, Transport and parking, Amenities, Schools, Nearby areas, Lifestyle (dining by cuisine incl. Indian), Things to consider, drive times, FAQs; breadcrumb Bayut > Areas > Dubai > area; heavy links to building pages and neighbouring guides; Arabic alternate.
- **Search page SEO (Observed):** H1 "Apartments for sale in Dubai"; link blocks: more searches, recommended searches, near Dubai, invest in off-plan, top searches by amenities/price/developer, long buying guide with FAQs, location list with counts.
- **SEO URLs (Observed):** `/for-sale/apartments/dubai/`, `/for-sale/property/dubai/{community}/{sub}/{project}/`, `/property/details-{id}.html`, `/area-guides/{area}/`, `/buildings/{building}/`, map via `?map_active=true`.
- **Copy:** Dated freshness and verification lines on cards; building (society) guides; "with floor plans" toggle; agent quality badges; amenity grouping; area guide template with ToC and FAQs; listing counts per locality in link blocks; area unit switch (sq ft / sq m).
- **Avoid:** Only a home icon as breadcrumb on search pages; empty "Regulatory Information" headings (show RERA data or hide the block).

## 13. Domain (Australia)

- **IA / top nav (Observed):** Find a Property (Buy, Rent, House and Land, New Homes, Rural, Search by school), Research (price estimates, suburb profiles, market analysis, auction results, sold), Find Agents, For Owners, News, Commercial.
- **Home hero (Observed):** "Know your next move"; location/school/project search; tabs Buy, Rent, House and Land, New Homes, Sold, Retirement, Rural. Sections: 3D tours, dream homes, new developments, owner tools, news, directory of states, cities and popular areas.
- **Search UX (Observed):** Price, beds, property type filters; sort (Featured default); List view vs Map view (`?displaymap=1`); "Inspections / Auctions" view; Create alert. Pagination `?page=N`. Breadcrumb Home > Sale > NSW. H1 with live count ("60298 Properties for sale in NSW").
- **Listing card (Observed):** Agency branding strip (logo, agent name, headshot), "New" badge, price guide or "Contact agent", address, type, beds/baths/parking/land; project cards grouping sub-listings.
- **Listing detail (Observed):** Breadcrumb Sale > NSW > Suburb > Type > Beds > Address; 18 photos + floorplan; Share, Shortlist; price guide; address H1; features; "Inspect today 12pm" + Enquire + phone; description with "Add notes"; "Domain says" (listing age, nearby sales activity); directions, Street View, "Add to my commutes"; inspection time slots + "Request a time"; school catchments (tabs Primary, Secondary, Private, Childcare); street profile (owner/renter split); suburb insights (median price, clearance rate, days on market, population, demographics); agent card with masked phone (click to reveal) + Enquire; similar listings from the same agency; **property FAQs** (beds, size, parking, price).
- **SEO (Observed):** LDP slug is full address + suburb + state + postcode + ID; search `/sale/{suburb-state-postcode}/`; og:type "product". No JSON-LD visible in text.
- **Copy:** Breadcrumb that encodes locality > type > BHK; visit slots with "Request a time" (site-visit booking); masked phone revealed on click (track lead intent); "Add notes" private notes on a listing; suburb insights and street profile on the LDP; property FAQ block (FAQPage schema candidate).
- **Avoid:** Duplicate directory blocks on the same page.

## 14. realestate.com.au (Australia)

- **Fetch status:** Blocked (robots disallow). Secondary + Known pattern.
- **IA (Known pattern):** Buy, Rent, Sold, New homes, Find agents, Home loans, News, Commercial.
- **Search UX (Known pattern):** Location chips, filters (price, beds, type, keywords), sort, map; saved searches and alerts; AI natural-language search launched (Secondary).
- **Listing detail (Secondary):** Larger high-resolution images, dynamic hero, "Tour the Property" image tour (premium tier), full-screen viewer using machine learning to highlight property features, stronger agent branding.
- **Area guides (Secondary):** Neighbourhoods pages: lifestyle editorial, people/community profile, median sale and rent, investment section, demographics, sold data. URL `/neighbourhoods`.
- **SEO (Known pattern):** `/buy/in-{suburb},+{state}+{postcode}/list-1`; LDP `/property-{type}-{state}-{suburb}-{id}`.
- **Copy:** Room-grouped photo tour; editorial "living in {area}" pages with "who lives here" sections.
- **Avoid:** Paywalling key media features behind premium tiers on our own site (all Pranjal listings should get the full layout).

---

## Patterns we will use for Pranjal

1. **Locality x type x BHK x purpose landing pages** with clean slugs, e.g. `/rent/andheri-west/2-bhk-apartments/`, `/buy/andheri-west/flats/`, `/commercial-lease/andheri-west/offices/`. H1 formula "2 BHK Flats for Rent in Andheri West" with live count. (Redfin, Zoopla, Bayut)
2. **Readable LDP URL** with key words and stable ID: `/property/2-bhk-flat-for-rent-lokhandwala-andheri-west-PP1234`; 301 on title edits, canonical always to the ID route. (Domain, Zillow)
3. **Breadcrumb trail that encodes the taxonomy**: Home > Rent > Andheri West > Lokhandwala > 2 BHK > {building}; emit BreadcrumbList JSON-LD. (Domain, Bayut)
4. **Mumbai material-information block** on every LDP: carpet area (and built-up), floor / total floors, facing, furnishing, parking type, maintenance per month, deposit, lock-in, OC/CC status, building age, MahaRERA number (for projects), water and power backup, pet/family/bachelor policy. Hide empty fields instead of showing empty headings. (Rightmove, Zoopla, Bayut "avoid")
5. **Freshness and verification line on cards and LDP**: "Verified by Pranjal on {date}" and "Last visited by our agent on {date}", plus a "Pranjal Verified" badge only for listings with documents checked in the CMS. Verified first as a sort/toggle. (Bayut, Property Finder)
6. **Card badges driven by CMS data**: New, Price reduced by ₹x, Back on market, Ready to move, Near metro, With floor plan, Exclusive. (Zoopla, Bayut)
7. **Price with qualifier and monthly cost**: show ₹ in lakh/crore formatting, qualifiers ("Negotiable", "Price on request", "All-inclusive"), and an "EMI from ₹x/month" link on sale prices; rent shows deposit and maintenance alongside. (Zoopla, Rightmove, Zillow payment breakdown)
8. **Sort options** including Newest, Price low/high, **Most reduced**, and Verified first. (Zoopla, Bayut)
9. **Map toggle with list as default on mobile**, map as split view on desktop; store map state in URL query (`?view=map`) and keep it out of the index. (Zillow, Domain, Bayut)
10. **Saved search + alerts** via WhatsApp or email, offered in a "Be the first to hear about new {2 BHK in Andheri West}" block after the first page of results; feeds CRM as a warm lead. (Bayut, Rightmove, Redfin)
11. **Site-visit slot booking on LDP**: inline date chips + "Request a time", creating a CRM task for the agent. (Redfin, Domain)
12. **Sticky contact bar on mobile LDP**: WhatsApp (prefilled with listing ref), Call (number revealed on tap and logged as a lead event), Enquire. (Property Finder, Domain masked phone)
13. **Agent card with quality badges** (response time, listings handled, years at Pranjal) and "View all properties by this agent". (Bayut TruBroker, Rightmove)
14. **Gallery with tabs**: Photos (count), Floor plan, Video, Map, plus "Request video" when no video exists; photos grouped by room. (Zoopla, Bayut, realestate.com.au)
15. **"Properties with floor plans" filter** as a quality signal and push for agents to upload plans. (Bayut)
16. **Building / society pages** (e.g. `/buildings/oberoi-springs/`) listing current rentals and sales, amenities, age, floor plans, past transactions summary; linked from LDPs and area guides. (Bayut building guides, Property Finder tower guides)
17. **Area guide template** for Andheri West micro-markets (Lokhandwala, Four Bungalows, Versova, DN Nagar, Oshiwara): ToC, overview, rent and sale price ranges by BHK, connectivity (metro line 1/2A, local station, airport and WEH drive times), schools, hospitals, food, things to consider, FAQs, live listing blocks, links to neighbouring areas. FAQPage + BreadcrumbList schema. (Bayut, realestate.com.au Neighbourhoods, Domain suburb insights)
18. **On-LDP locality insights**: median rent for this BHK in this locality, listing age, nearby similar transactions. (Domain "Domain says", Bayut similar transactions)
19. **Property FAQ block on each LDP** auto-generated from structured fields (beds, carpet area, parking, price, deposit). Good for long-tail and AI answers. (Domain)
20. **SEO link blocks** under results: other BHKs in this locality, nearby localities with counts, by feature (with parking, furnished, pet-friendly), by budget ("under ₹50k rent"). (Zoopla, Bayut, Redfin)
21. **Separate commercial tree** (`/commercial-lease/`, `/commercial-sale/`) with its own filters (carpet area range, workstation count, furnished/bare shell, pantry, power load). (Property Finder, Rightmove Commercial)
22. **New-project pages** at `/projects/{developer}/{project}/` with MahaRERA number, possession date, configuration table, payment plan, floor plans, and "Book a consultation" CTA. (Property Finder, Bayut, Knight Frank)
23. **Owner lead magnet**: "List your property with Pranjal" and a simple rent/price estimate request on home and area pages (not an automated number, a callback from an agent). (Rightmove valuation, Zillow, Coldwell Banker CB Estimate)
24. **Trust strip and transparency pages**: years in Andheri West, deals closed, families housed; published brokerage fees page; scam-avoidance page (no token payments to unknown accounts). (Knight Frank, Savills, Compass)
25. **Structured data set**: RealEstateListing (with Offer: price, priceCurrency INR, availability) wrapping an Apartment / House / Accommodation entity (floorSize, numberOfRooms, address, geo), BreadcrumbList on all pages, FAQPage on area guides and LDP FAQs, ItemList on search pages, RealEstateAgent + LocalBusiness for the office, Person for agents. Verify with Google Rich Results Test, since none of the portals' JSON-LD could be confirmed this session. (Known pattern across Zillow/Redfin/Realtor.com, adapted)

## Avoid

- Hiding search behind a tool-first hero (Coldwell Banker) or having no search on the home page (Knight Frank global).
- Automated valuations shown as numbers without local data (Zillow Zestimate criticism); use agent callback instead.
- Empty section headings ("Regulatory Information" with no data, "Local area information" with no content) seen on Bayut and Zoopla; render only blocks that have data.
- Inconsistent result counts between header and H1 (Zoopla).
- Property search on a separate subdomain (Savills), `.html` suffixes and query-ID URLs as primary routes (Property Finder), numeric IDs mid-path in location URLs (Redfin).
- Facet combinations creating indexable near-duplicates (`all-types/all-beds` on Knight Frank); canonicalise, noindex thin facets, index only curated locality x type x BHK pages.
- No breadcrumbs on LDPs (Rightmove, Zoopla) which loses internal links and BreadcrumbList.
- Duplicate directory link blocks on one page (Domain).
- Gating key media or exclusives behind registration or premium tiers (Compass exclusives, realestate.com.au premium tour); every Pranjal listing gets the full layout.
- Heavy client-only JS apps for landing pages (Zillow-style first load); Pranjal SEO pages should be server-rendered/static in Next.js with images optimised.
- Ad and partner clutter on LDPs (mortgage partner badges everywhere); one EMI calculator is enough.
