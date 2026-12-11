# Phase 0 Website Research: India Group

Pranjal OS, Pranjal Properties (Veera Desai Road, Andheri West). Researched 11 Dec 2026.

## Method and confidence

- **Observed**: fetched the live page (text extraction) on 11 Dec 2026.
- **Secondary**: from search results, press, third-party articles or partner pages (e.g. JLL Homes pages about a developer project).
- **Known pattern**: from established, widely documented behaviour of the site, not re-verified this session. Treat as a hypothesis to confirm before building against it.

Limits this session:
- 99acres and PropTiger returned errors, MagicBricks blocked fetches. Their sections are Secondary or Known pattern.
- The text extractor strips `<script>` tags, so JSON-LD could not be confirmed on any site. Raw HTML fetch (curl) was blocked by network policy. "Schema seen" below says "not visible" where we looked and found only meta/OG tags. A schema check with Google Rich Results Test or view-source should be done by a human before Phase 1.
- Code Estate, Properties by Ru, and Abrar Teli / Raees Realty: no website found by search. Treated as social-first operators; confirm handles with the client.
- The web-fetch budget ran out near the end, so Casa Ideal's /listings.html page and its calculators were not opened.

## Summary table

| Site | Group | Strongest pattern | URL pattern example | Schema seen | Confidence |
|---|---|---|---|---|---|
| Casa Ideal (casaideal.in) | Local broker | Agent and per-project MahaRERA numbers everywhere, prefilled WhatsApp enquiry on every card, area directories with sub-area counts | `/projects/{slug}.html`, `/homes/{slug}.html`, `/{area}-projects.html`, `/guides/{slug}.html` | Not visible (OG/Twitter meta only) | Observed |
| 99acres | Portal | Locality price trends (1 to 3 yr ₹/sq ft), resident reviews, verified and owner/dealer filters | `/property-for-sale-in-andheri-west-mumbai-ffid`, `/property-rates-and-price-trends-in-...-prffid` | Not checked (fetch failed) | Secondary / Known pattern |
| MagicBricks | Portal | Very deep filters (carpet vs super area, owner vs agent, facing, furnishing), contact gated after a free quota | `/property-for-sale-in-andheri-west-mumbai-pppfs`, `/propertyDetails/...` | Not checked (blocked) | Secondary / Known pattern |
| Housing.com | Portal | Programmatic locality SERPs with sub-locality price cards, FAQ block and dense internal link blocks; government-registered transaction data | `/in/buy/mumbai/andheri_west`, `/in/buy/resale/page/{id}-{slug}`, `/andheri-west-mumbai-overview-{hash}` | Not visible; OG type `Product` on locality page | Observed |
| NoBroker | Portal (owner) | Rental-native filters (tenant type, availability date, parking type), "Get Owner Details" gate, society (project) pages with sub-pages | `/flats-for-rent-in-andheri_west_mumbai`, `/{society}-{locality}_mumbai-prjt-{id}` | Not visible | Observed |
| Square Yards | Portal / broker | Locality overview with registration data, rental yield, travel-time tool; listing detail with carpet area and unit toggles, named agent with experience | `/andheri-west-in-mumbai-overview-894`, `/resale-{bhk}-{area}-sq-ft-apartment-in-{project}/{id}` | Not visible | Observed |
| Knight Frank India | Advisory | Research-led authority; no consumer listings | `/research/reports/{slug}` | Not visible | Observed |
| Anarock | Advisory | Research hub and stat counters; no consumer listings | `/research/...` | Not visible | Observed |
| JLL Homes India | Broker portal (new projects) | Project page with RERA QR code, neighbourhood scores, EMI calculator, "More in the area"; publishes `llms.txt` | `/apartments-new/mumbai/{project-slug}` | Not visible; breadcrumb visible | Observed |
| PropTiger | Portal (new projects) | Advisor-assisted site visits for new launches | `/mumbai/andheri-west/...` | Not checked (fetch failed) | Known pattern |
| Lodha | Developer | Project as a mini-site: `/amenities`, `/location`, `/plans`, `/price`, `/gallery` sub-pages; RERA box with QR near top | `/projects/residential-property-in-worli/lodha-world-view/location` | Not visible | Observed |
| Godrej Properties | Developer | Hero with "starting from" price + possession date + configs; sticky anchor nav incl. "Compliances" | `/mumbai/residential/godrej-bayview` | Not visible | Observed |
| Oberoi Realty | Developer | Restraint: few projects, landmark-distance line per card, RERA numbers per tower | not captured | Not visible | Observed (partial) |
| Kalpataru | Developer | Numbered slide-out menu, video hero carousel, OTP on enquiry form, SEO typology pages | `/mumbai/kalpataru-vian`, `/mumbai/projects-in-juhu` | Not visible | Observed |
| Sunteck | Developer | Tiered luxury taxonomy (Uber, Ultra, Premium...); ODC Goregaon W projects relevant to Pranjal | `/pinnacle/`, `/signia-pearl/` | Not visible | Observed |
| Kanakia | Developer | Not fetched; Andheri E (Rainforest) inventory widely syndicated on JLL/Square Yards | n/a | n/a | Secondary |
| Piramal Realty | Developer | Navy palette, video hero, stat counters, footer organised by intent (neighbourhood, ready, new launch, BHK) | `/project-mahalaxmi`, `/residential-property-in-mahalaxmi` | Not visible | Observed |
| Hiranandani | Developer | Direct PDF brochures (ungated) | `/brochure/{name}.pdf` | n/a | Secondary |
| Malhotra Real Estate | Local broker | Template site, no listings (agency check 1 Dec) | n/a | n/a | Secondary (agency) |
| Tirupati Estate Consultants | Local broker | 4.9 (167) Google rating, "coming soon" site | n/a | n/a | Secondary (agency) |
| Laxmi Kripa Estate Agency | Local broker | 5.0 (108) reviews, no working site | n/a | n/a | Secondary (agency) |
| RK Mumbai Realtors (Ravi Kewalramani) | Local broker / media | 200K+ Instagram, 25K YouTube, Bandra to Andheri, title-vetting positioning | rkmumbairealtors.com | n/a | Secondary (sponsored press) |
| Rafique Merchant | Media brand | 257K Instagram; video-first luxury tours | n/a | n/a | Secondary (agency) |
| Code Estate, Properties by Ru, Abrar Teli / Raees Realty | Local / social | No website found | n/a | n/a | Not found |

---

## Portals and brokers

### Casa Ideal (casaideal.in), studied most deeply

**IA (Observed).** Four mega-menu groups: Properties (New Projects, 11 area pages from Andheri West to South Mumbai, Resale, Rentals, All listings), Explore (Video Tours, Developers, Commercial, Calculators, Payment-plan calculator, Vastu Tool, Guides), Services (Commission Structure published openly, List Property, Post Requirement, Redevelopment), Contact (About the founder, testimonials, Join Us/Partner).

**Home hero.** Positioning line "trusted partner in Andheri West", three intent buttons (Buy, Rent, New Projects), plus a classic search widget: Buy/Sell/Rent tabs, Residential/Commercial, Type (New/Resale), Location (11 areas), BHK (1 to 5+), Budget. A second "type or speak" natural-language box sits beside it. A "Find my home" quiz is also offered.

**Listing card.** Photo with badge (New project / Resale / For rent) and optional "Video" label; project name; locality; configurations; price line with explicit qualifiers ("From ₹X Cr + taxes", "all-in", "₹/sq ft", "negotiable", "₹/month"); project MahaRERA no. on new-project cards; carpet area on resale cards; furnishing on rental cards. Buttons: Enquire (prefilled WhatsApp tagged "[Website]"), Call, Details, "Request call back".

**Project detail (`/projects/45th-marine.html`).** Single hero image (no gallery), "From" price, configuration table (config, carpet size, price), a note asking buyers to confirm whether areas are RERA carpet, a dated "MahaRERA check" block (registration, possession on record vs proposed, complaints, litigation marked "not verified") with a "Verify on MahaRERA" link, highlights in place of amenities, floor plans and price sheets "on request" via WhatsApp, embedded Google Map, link to payment-plan calculator (stamp duty, GST, stages), Instagram reel embed, visible breadcrumb. No similar listings, no FAQ, no ₹/sq ft.

**Resale detail (`/homes/flora-heights.html`).** Thin: one image, price (negotiable), carpet area, a few highlights (floor band, parking count, Vastu). Missing: ₹/sq ft, floor number, facing, furnishing, age, maintenance, society facts, map, similar listings.

**Area page (`/andheri-west-projects.html`).** Directory of ~92 projects with sub-area filter chips with counts (Andheri West 46, Versova 18, Oshiwara 15, Four Bungalows 6...), grouped into "Marketed by us", "More projects" (text-only, price on request), and "Older registrations". Dated note on when RERA numbers were checked. No locality guide copy, no price trends, no FAQ, no sorting. Sub-area counts do not add up to the heading total.

**Rentals (`/rentals.html`).** 20 listings, filters only Area (incl. Veera Desai Road, Yari Road, Shastri Nagar), BHK, Budget. Cards show rent, sometimes carpet or furnishing. No deposit, maintenance, pets, tenant-type, availability date, floor, or last-updated stamp.

**Trust signals.** Agent MahaRERA no. repeated in hero, founder block, listing area and footer; Google rating with review excerpts; builder partner logos with project counts; published commission structure; "honest advice" value claims; disclaimer. Inconsistent counts in header (131 vs 69 vs 157) undermine trust.

**Lead capture.** Entirely WhatsApp-led: wa.me links with prefilled context, "callback" modal that is just name + phone then "Send on WhatsApp". "Book a site visit" link is a dead `#`. No OTP, no gating, no CRM (agency note).

**Guides.** Five buying guides (documents checklist, token-payment checks, Vastu, builder-direct vs consultant) plus a free Vastu tool. No blog cadence.

**SEO.** Static `.html` URLs, descriptive titles ("{Project}, {address}: new project | Casa Ideal"), canonical + OG present. No JSON-LD visible. Area pages are directories rather than content-rich landing pages.

**Copy:** RERA-first honesty (dated verification block), price qualifiers, prefilled WhatsApp with source tag, sub-area chips with counts, published commission, practical guides.
**Avoid:** single-image listings, thin resale/rental facts, mismatched counts, dead CTAs, no structured data, no ₹/sq ft.

### 99acres (Secondary / Known pattern)

- Filters (Known pattern): BHK, budget, carpet vs super built-up area, posted by owner/dealer/builder, verified, RERA registered, construction status, furnishing, with photos/videos, amenities, facing, floor.
- Locality "price trends" tool comparing ₹/sq ft over 1 to 3 years and resident reviews (Secondary: medianews4u comparison article, Nov 2026).
- Contact gated behind login + mobile OTP ("Contact Owner/Dealer", "View phone") (Known pattern).
- URL slugs end in type codes: `-ffid` (locality SERP), `-spid-{id}` (listing), `-npxid-{id}` (project), `-prffid` (price trends) (Known pattern).
- **Copy:** price-trend pages per locality, resident reviews. **Avoid:** cryptic URL suffixes, mandatory OTP before seeing a number.

### MagicBricks (Secondary / Known pattern)

- Free contact quota (about five contacts) then paid packages (Secondary).
- Deepest Indian-specific filter set: carpet vs super area, transaction type (new/resale), possession, furnishing, owner vs agent, facing, overlooking, parking, ownership type (Known pattern).
- Detail page shows ₹/sq ft, carpet and super area side by side, "Status", "Transaction", "Furnishing", "Facing", "Overlooking", "Car parking", "Ownership" fact grid; price-trend widget (Known pattern).
- **Copy:** the fact-grid vocabulary Indian buyers expect. **Avoid:** paywalled contact, ad-heavy layouts.

### Housing.com (Observed)

- Locality SERP `/in/buy/mumbai/andheri_west`: H1 with "Last Updated" date stamp; filters for property type, BHK (1 RK to 5+), price slider to 20+ Cr, sale type (New Booking / Resale), construction status, Verified toggle, "More filters".
- Cards: RERA tag, "Zero Brokerage", "Verified Resale / Verified New Booking" badges, avg ₹/sq ft, built-up area, possession, amenity chips, "Updated X weeks ago", photo counter.
- Sub-locality price cards (Lokhandwala Complex ~₹38,250/sq ft, Versova ~₹32,473, 1-year change %), school/hospital/transit context, ~8 FAQs, huge internal link blocks (by BHK, budget, type, sub-locality), 30 per page pagination.
- Listing detail: images and videos, price, brokerage amount disclosed, ₹/sq ft, built-up only (no carpet), fact list (floor of total, facing, furnishing, parking, age, balconies), amenities, developer card, nearby with walking times, **price estimate range vs listing price**, project vs locality price comparison, locality rating, similar/owner/recent carousels, contact behind sign-in.
- Locality overview: Quick Insights, "What is good / What can be better", **government-registered transactions (Maharashtra IGR)**, FAQs.
- **Copy:** last-updated stamps, FAQ + internal link blocks on locality SERPs, sub-locality price cards, "good / could be better" honesty. **Avoid:** inconsistent counts on the same page, built-up-only areas in Mumbai.

### NoBroker (Observed)

- Rent SERP filters built for rentals: BHK (incl. 1 RK), rent range, availability (immediate / 15 / 30 / 30+ days), preferred tenants (Family, Company, Bachelor M/F), furnishing, parking (2W/4W), "owner hosting a visit", lease-only. No pet filter, no deposit filter.
- Card: rent (negotiable flag), "No extra maintenance", deposit, built-up, furnishing, tenant preference, available-from date, nearby. CTA "Get Owner Details" (gated), Save Search, Post Requirement (alerts).
- Society pages (`/lokhandwala-complex-andheri-west_mumbai-prjt-{id}`) with sub-pages for floor plan, photos, location, amenities, FAQs; locality rent ranges by BHK. Data quality is poor (price range contradicts listings, wrong pincode).
- **Copy:** rental filter vocabulary, society pages as SEO hubs, saved search alerts. **Avoid:** placeholder/contradictory society data, upsell banners in results.

### Square Yards (Observed)

- Locality overview: rating and rank, connectivity, rental yield (~3.8%), registration data (count, value, average registration rate), demand vs supply by BHK, news feed, travel-time tool, reviews, "Download Locality Report" (lead magnet).
- Listing detail: ~17 images incl. floor plan and master plan, ₹/sq ft, carpet area with sq ft / sq m / sq yd toggle, floor x of y, facing, flooring, tower, itemised furnishing, grouped amenities, project facts (units, acres), developer delivery record, nearby tables, **named agent with years of experience and listing count**, "View Number" and "Request for Call" and "Book an Appointment", breadcrumb, footer EMI and stamp duty calculators.
- URL encodes BHK, carpet area and project: `/resale-2-5-bhk-850-sq-ft-apartment-in-gundecha-symphony/9404159`.
- **Copy:** named agent card, unit toggles, URL slugs with BHK + area + society, downloadable locality report. **Avoid:** unexplained gaps between "average price" and "registration rate".

### Knight Frank India and Anarock (Observed)

- Both are B2B advisory sites with no consumer search. Value is in authority: research report libraries, stat counters (years, experts, offices, ₹ transacted), named leadership, newsroom.
- **Copy:** a small "Market notes" section citing these reports for Andheri West micro-markets. **Avoid:** corporate tone on a consumer broker site.

### JLL Homes India (Observed)

- Project page: carousel with Photos / Floor Plan / 360 / Video tabs; config table (here every price was "0", i.e. "Price on Request"); **RERA no. plus QR code image**; facilities list; ungated brochure PDF; "Neighbourhood Intelligence" scores (livability, safety, connectivity) and distances; EMI calculator; Call / View Number / WhatsApp / Schedule Visit; callback form with consent checkboxes; "More in the area" carousel; visible breadcrumb.
- Publishes `/llms.txt` with preferred pages, canonical sitemap, URL patterns to avoid (filters, sort params) and citation guidance.
- **Copy:** RERA QR, llms.txt for AI search, "More in the area". **Avoid:** zero-filled price tables.

### PropTiger (Known pattern)

- New-project marketplace (same group as Housing.com). Project pages with config price list, RERA, builder track record, advisor-assisted site visit booking and "free pick-up" style offers. Fetch failed this session.

---

## Developers (design benchmarks)

### Lodha (Observed)
- Project as mini-site with sub-pages: About, Amenities, Location, Plans, Prices, Gallery, each its own URL (`/.../lodha-world-view/location`). Persistent header with Enquire, Call, Chat (WhatsApp prefilled).
- RERA box near the top with MahaRERA number, portal link and **QR code**, repeated near the bottom; short disclaimer on OC/possession.
- Plans toggled by BHK with labelled unit thumbnails; prices on a separate sub-page; plans not gated. Named design partners as trust (architects, interiors, landscape).
- Aspirational copy mixed with hard facts (storeys, acres, open space %).

### Godrej Properties (Observed)
- Hero carries the decision facts: locality, "starting from" price, possession month, configurations, "Schedule a visit".
- Sticky anchor nav: Overview, Location, Price, Amenities, Gallery, Download, **Compliances** (RERA PDFs, MahaRERA link, QR codes, ungated).
- EMI calculator, static map with drive times, amenity icon grid, callback form with country picker and opt-in. Price exclusions stated (GST, other charges).
- URL `/mumbai/residential/{slug}`; SEO hub links by city, BHK, locality, "flats near {landmark}".

### Oberoi Realty (Observed, partial)
- Premium restraint: few projects grouped by location, each with status and one **landmark distance line** ("2.2 km from Bandra Worli Sea Link"). RERA numbers listed per tower/phase. Disclaimer flags renders vs photos.

### Kalpataru (Observed)
- White, minimal, uppercase headings, video hero carousel, numbered slide-out menu.
- Project finder: tabs by type plus city, locality, BHK filters (no budget or possession).
- Enquiry form with **mobile OTP** and consent for SMS/WhatsApp/RCS; brochure effectively gated behind it.
- SEO typology/locality pages (`/mumbai/projects-in-juhu`, `/2-bhk-flats-in-thane`).

### Sunteck (Observed)
- Video hero, restrained tone, image labels "Artist's Impression". Luxury tier taxonomy (Uber, Ultra, Premium, Marquee, Aspirational).
- Relevant inventory: SunteckCity 1st/2nd/4th Avenue and Altavia at ODC, Goregaon W (Pranjal micro-market), Sunteck Pinnacle commercial.
- Weak points: stat counters rendering as "0+", misspelled slug, many keyword links pointing to the same page.

### Piramal Realty (Observed)
- Navy (#003366), full-bleed video hero, stat counters (homes delivered, towers, sq ft), resident video stories, image labels "Artistic Impression" vs "Actual Image".
- Footer organised by buyer intent: neighbourhood, location, ready to move, new launch, typology, neighbourhood guides.
- Site-visit form requires many fields incl. country (NRI). No per-project RERA numbers on home.

### Kanakia (Secondary)
- Not fetched. Projects such as Rainforest (Andheri E) and Codename Future are widely syndicated on JLL Homes and Square Yards with floor-plan sub-pages. Useful only as an Andheri-adjacent inventory reference.

### Hiranandani (Secondary)
- Brochures served as direct PDFs (`/brochure/{name}.pdf`), i.e. ungated and indexable. Not fetched further.

Developer takeaways for Pranjal's new-project pages: decision facts in the hero, sticky section nav, RERA box with QR and dated check, BHK-toggled plans, price exclusions stated, ungated basics with soft-gated price sheet.

---

## Mumbai brokers and local competitors

- **Casa Ideal**: see above. Strongest local site; the benchmark to beat.
- **Malhotra Real Estate (Lokhandwala)**: template site, stock images, no listings, Instagram ~3.5K (agency, 1 Dec). Fetch blocked this session.
- **Tirupati Estate Consultants (Four Bungalows)**: 4.9 (167 reviews), "coming soon" site (agency).
- **Laxmi Kripa Estate Agency**: 5.0 (108 reviews), linked site does not exist (agency).
- **RK Mumbai Realtors / Ravi Kewalramani**: second-generation firm (est. 1988), Bandra to Andheri, 200K+ Instagram, 25K+ YouTube, positioning on title vetting and independent lawyers, celebrity clientele claims (Secondary, sponsored article; site not fetched).
- **Rafique Merchant**: 257K Instagram media brand, video-first luxury tours (agency).
- **Code Estate, Properties by Ru, Abrar Teli / Raees Realty**: no website surfaced in search; likely Instagram/WhatsApp-only. Ask client for handles.

## Local competitive gap for Pranjal

1. **Nobody local has structured, trustworthy rentals.** Casa Ideal has 20 rentals with only area/BHK/budget filters and no deposit, maintenance, tenant type, pets or availability date. Laxmi Kripa, Tirupati and Malhotra have no listings at all. Pranjal is rental-heavy on Veera Desai Road, Lokhandwala and Oshiwara, so a NoBroker-grade rental search with broker service is open ground.
2. **No local site has real locality content.** Casa Ideal's area pages are directories; portals own "Lokhandwala price per sq ft" style queries with generic data. Micro-market guides for Lokhandwala, Four/Seven Bungalows, Yari Road, Versova, Oshiwara, JVLR with ₹/sq ft bands, rent bands by BHK, society lists and commute times are unclaimed by local brokers.
3. **Society (building) pages.** Andheri West buyers search by building (e.g. specific Lokhandwala and Oshiwara societies). Only portals (NoBroker, Housing) have these and their data is often wrong. A broker with on-ground knowledge can publish accurate society pages.
4. **No structured data anywhere local.** Casa Ideal shows no JSON-LD; no local competitor has RealEstateAgent, Offer or FAQ schema. Easy technical lead.
5. **Lead handling.** Casa Ideal pushes everything to WhatsApp with no CRM; reviews-rich agencies (Laxmi Kripa 108, Tirupati 167) have no site to convert search traffic. Pranjal can combine WhatsApp-first UX with CRM capture (source, listing, intent) behind the scenes.
6. **Review strength is not displayed.** Competitors with the best Google ratings have no website; Casa Ideal shows only 10 reviews. Pranjal can surface Google reviews properly.
7. **Commercial lease** is almost absent on local sites (Casa Ideal has one commercial card). Pranjal's commercial lease line along Veera Desai Road / Andheri industrial estates / Link Road is a gap.
8. **Video is owned by Instagram brands** (Rafique Merchant, RK Mumbai Realtors). Embedding Pranjal's own reels on listings and locality pages connects the social audience to indexable pages.

## Patterns we will use for Pranjal

1. **Agent MahaRERA number in header/footer and on every new-project card with "Verify on MahaRERA" link.** (Casa Ideal, Lodha)
2. **Dated RERA check block on project pages**: registration no., possession on record vs proposed, "checked on {date}". (Casa Ideal)
3. **RERA QR code image on project pages.** (Lodha, Godrej, JLL Homes)
4. **Prefilled WhatsApp enquiry on every card and detail page**, message carrying listing ID and source page, also logged to CRM before redirect. (Casa Ideal, improved)
5. **Price qualifiers as a controlled vocabulary**: "From", "+ taxes", "all-in", "negotiable", "/month", with a glossary tooltip. (Casa Ideal)
6. **Always show ₹/sq ft on carpet area**, label area basis explicitly (RERA carpet / carpet / built-up), with sq ft / sq m toggle. (MagicBricks, Square Yards)
7. **Indian fact grid on listing detail**: floor x of y, facing, furnishing (with itemised list), parking (covered/open, count), age, maintenance, society name, possession, ownership. (MagicBricks, Housing, Square Yards)
8. **Rental-native filters and card fields**: rent, deposit, maintenance included or not, available-from, tenant preference (family / company / bachelors), pets allowed, parking, furnishing. Add a pet-friendly filter, which NoBroker lacks. (NoBroker)
9. **Sub-area chips with live counts** on locality pages (Lokhandwala, Four Bungalows, Seven Bungalows, Yari Road, Versova, Oshiwara, JVLR), computed from the DB so counts always reconcile. (Casa Ideal, fixed)
10. **Locality guide pages** with ₹/sq ft band, rent band by BHK, society list, commute times, schools/hospitals, "what's good / what could be better", FAQ and "last updated" stamp. (Housing, Square Yards)
11. **Society pages** (`/societies/{slug}`) with facts, live listings in that building, rent/sale bands by BHK, amenities, map. (NoBroker, done accurately)
12. **"Last updated" stamp** on SERPs and listings; auto-hide stale listings. (Housing)
13. **Hero decision facts on project pages**: locality, starting price, possession month, configurations, "Schedule a visit". (Godrej)
14. **Sticky section nav on project pages**: Overview, Prices, Plans, Amenities, Location, Compliances. (Godrej, Lodha)
15. **BHK toggle for floor plans with labelled unit types**, basic plans ungated, detailed price sheet soft-gated via WhatsApp/phone (no OTP). (Lodha, Casa Ideal)
16. **Payment-plan + stamp duty + EMI calculator** (Maharashtra stamp duty, metro cess, registration, GST for under-construction), linked from every sale listing. (Casa Ideal, Square Yards, JLL Homes)
17. **Named agent card** with photo, years of experience, languages, active listings, direct call/WhatsApp. (Square Yards)
18. **Similar listings / "More in the area"** carousel on every detail page, same sub-area first. (JLL Homes, Housing)
19. **Landmark distance line on cards** ("6 min to Lokhandwala Metro", "on Veera Desai Road"). (Oberoi Realty)
20. **Reels embedded on listings and locality pages**, plus a video-tours index filterable by locality. (Casa Ideal, Rafique Merchant)
21. **Published commission structure and practical buyer/tenant guides** (documents checklist, token-amount checks, rental agreement and police verification). (Casa Ideal)
22. **Programmatic SEO URLs** that read naturally: `/rent/2-bhk-flats-in-lokhandwala`, `/buy/{bhk}-bhk-{area}-sq-ft-in-{society}-{id}`, `/projects/{slug}`, `/areas/{slug}`, `/societies/{slug}`; no `.html`, no cryptic suffixes. (Square Yards, Housing, improved)
23. **JSON-LD everywhere**: RealEstateAgent + LocalBusiness (site), BreadcrumbList, ItemList on SERPs, RealEstateListing/Accommodation + Offer on listings, ApartmentComplex/Place on societies and projects, FAQPage on locality pages. (Gap: none of the observed sites exposed it)
24. **Internal link blocks** at the foot of SERPs: by BHK, budget, sub-area, rent vs buy. (Housing, Piramal footer by intent)
25. **`llms.txt`** listing canonical locality, society and project pages, and filter params to avoid. (JLL Homes)

## Avoid

- Mismatched counts across header, directory and filters (Casa Ideal, Housing, NoBroker all do this). Compute counts from one query.
- Single-image listings and listings with no facts beyond price and BHK (Casa Ideal resale).
- Dead CTAs such as a "Book a site visit" link pointing to `#` (Casa Ideal).
- Contact paywalls, mandatory login, or OTP before showing a broker's number (MagicBricks, 99acres, Housing). Pranjal is the broker; friction costs leads.
- Zero-filled or placeholder data: "₹0" price tables (JLL Homes), "0+" stat counters (Sunteck), contradictory society price ranges and pincodes (NoBroker).
- Built-up or super built-up area without carpet area in Mumbai (Housing listing).
- Cryptic URL suffixes (`-ffid`, `-pppfs`) and many keyword links pointing at one page (99acres, MagicBricks, Sunteck).
- Upsell banners (loans, interiors, refer-and-earn) inside search results (NoBroker).
- Long all-mandatory enquiry forms with broad marketing consent that overrides DNC (Piramal, Kalpataru). Keep Pranjal's form to name + phone + intent, with an honest consent line.
- Corporate research tone on consumer pages (Knight Frank, Anarock); cite their data briefly instead.
- Unlabelled renders. Label "Actual photo" vs "Artist's impression" (Piramal, Sunteck do this well).
- Stale listings without a date; hide or mark "let out / sold" instead.
