# Website research (Phase 0)

Two detailed studies back this file:
- [websites-global.md](websites-global.md): Zillow, Redfin, Compass, Sotheby's, Coldwell Banker, Realtor.com, Rightmove, Zoopla, Savills, Knight Frank, Property Finder, Bayut, Domain, realestate.com.au.
- [websites-india.md](websites-india.md): 99acres, MagicBricks, Housing.com, NoBroker, Square Yards, Knight Frank India, Anarock, JLL Homes, PropTiger; Lodha, Godrej, Oberoi, Kalpataru, Sunteck, Kanakia, Piramal, Hiranandani; Casa Ideal, Malhotra, Tirupati, Laxmi Kripa, Rafique Merchant and other Mumbai brokers.

Limits: no JSON-LD could be confirmed on any site (fetch stripped scripts); verify key competitor pages with Google's Rich Results Test before launch. 99acres, MagicBricks, PropTiger, realestate.com.au, Sotheby's and Realtor.com were read from secondary sources only. Code Estate, Properties by Ru and Abrar Teli / Raees Realty were not found online (likely Instagram only; ask Pranjal for handles).

## The local opening
No Andheri West broker has structured rentals, real locality guides, society pages, structured data or CRM capture. The best-reviewed agencies (Laxmi Kripa 108 reviews, Tirupati 167) have no working website. Casa Ideal is the only real local site, and it has single-image listings, no ₹/sq ft, thin rental facts, mismatched counts and leads that go only to WhatsApp.

## Patterns we will use (merged, deduplicated)
1. Programmatic landing pages by purpose x locality x type x BHK with live counts and H1 formula ("2 BHK Flats for Rent in Lokhandwala, Andheri West"). (Redfin, Zoopla, Bayut, Square Yards)
2. Readable listing URLs ending in a stable short code; 301 on slug change; canonical to code. (Domain, Zillow)
3. Breadcrumbs that encode the taxonomy, with BreadcrumbList JSON-LD. (Domain, Bayut)
4. Mumbai "material information" block: carpet (and built-up) area with basis label, ₹/sq ft, floor x of y, facing, furnishing list, parking, maintenance, deposit, lock-in, OC/CC, age, MahaRERA, backup, tenant and pet policy. Hide empty fields. (Rightmove, Zoopla, MagicBricks, Housing)
5. Rental-native filters and card fields: rent, deposit, maintenance included, available from, tenant preference (fair-housing safe values only), pets, parking, furnishing. (NoBroker, extended)
6. Freshness and verification: "Verified by Pranjal on {date}", "Last visited {date}", Verified-first sort; badge only when documents are checked in the PMS. (Bayut, Property Finder)
7. Card badges from data: New, Price reduced by ₹x, Ready to move, Near metro, Floor plan, Video, Exclusive. Landmark distance line. (Zoopla, Bayut, Oberoi)
8. Price qualifiers as a controlled vocabulary, Indian formatting, "EMI from ₹x/month" on sale, deposit + maintenance on rent. (Casa Ideal, Zillow)
9. Sorts: Newest, Price, Most reduced, Verified first. (Zoopla, Bayut)
10. List default on mobile, list + map split on desktop, map state in URL and noindexed. (Zillow, Domain)
11. Saved search and alerts on WhatsApp/email after page one of results, feeding the CRM. (Bayut, Rightmove, Redfin)
12. Visit slot chips on the listing page ("Request a time") creating a CRM visit request. (Redfin, Domain)
13. Sticky mobile contact bar: WhatsApp prefilled with listing code (logged to CRM before redirect), Call (logged), Enquire. No OTP or login wall. (Property Finder, Casa Ideal improved)
14. Named agent card with photo, languages, response time, listings. (Square Yards, Bayut)
15. Gallery tabs: Photos (count), Floor plan, Video, Map, 360; "Actual photo" vs "Artist's impression" labels. (Zoopla, Bayut, Piramal)
16. Society (building) pages with live listings, rent/sale bands by BHK, amenities, age, OC. (NoBroker, Bayut)
17. Area guides with ToC, price and rent bands, connectivity, schools, "good / could be better", FAQs, sub-area chips with counts from the DB, last-updated stamp. (Housing, Bayut, Casa Ideal fixed)
18. On-listing locality insight (median rent for this BHK here) and auto FAQ from structured fields. (Domain)
19. SEO link blocks under results: other BHKs, nearby localities, features, budgets. (Zoopla, Housing)
20. Separate commercial tree with its own filters (workstations, bare shell, power load). (Property Finder)
21. Project pages: hero decision facts, sticky section nav incl. Compliances, MahaRERA number + QR + dated check, BHK plan toggle, soft-gated price sheet. (Godrej, Lodha, Casa Ideal)
22. Calculators: EMI, Maharashtra stamp duty (women concession, metro cess), registration, rent vs buy, payment plan. (Casa Ideal, Square Yards)
23. Trust pages: published brokerage, "How we handle deposits", scam-avoidance, real Google reviews. (Knight Frank, Casa Ideal)
24. Reels embedded on listings and area pages, plus a video-tour index. (Casa Ideal, Rafique Merchant)
25. Owner lead magnet: "List your property" and "Get a rent/price estimate" (agent callback, no automated number). (Rightmove, Zillow avoided)
26. JSON-LD: RealEstateAgent + LocalBusiness, BreadcrumbList, ItemList, RealEstateListing + Offer + Accommodation, ApartmentComplex/Place, FAQPage, Article; plus llms.txt. (JLL Homes llms.txt)

## Avoid
Contact paywalls and OTP before contact; mismatched counts; single-image or fact-free listings; built-up without carpet; dead CTAs; empty headings; cryptic URL suffixes; indexable facet duplicates; search on a subdomain; heavy client-only JS on SEO pages; upsell clutter; automated valuations; long all-mandatory forms with broad consent; stale undated listings; unlabelled renders.
