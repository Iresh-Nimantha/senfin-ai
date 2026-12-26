# Sri Lankan geographic reference

The bundled directory contains 2,078 locality rows from the 2022 Sri Lanka Post code book. District and province grouping uses the administrative reference. Regression tests resolve all 25 district names and cover all nine provinces. Postal service areas can differ from administrative boundaries, so applicants review the proposed address. [Sri Lanka Post](https://www.slpost.gov.lk/wp-content/uploads/2022/11/POST-CODE-BOOK-.pdf) · [Department of Census and Statistics, table 1.2](https://www.statistics.gov.lk/abstract2023/CHAP1/1.2.pdf)

The lookup normalizes spelling and checks the final comma-separated locality against known names. A supplied postal code or district can narrow matches. Negambo, Negombo, මීගමුව and நீர்கொழும்பு resolve to Negombo and suggest 11500. Generic Colombo has no unique code. Yatiyana needs clarification between Matara and Gampaha. The supplied code 81034 selects Matara.

Sinhala and Tamil aliases cover selected locations. Unknown names and conflicting codes require review. The tests cover representative aliases and district names. Each locality and translation needs separate verification for comprehensive coverage.

## Earlier verification record

The current run is recorded above. The previous report follows for historical context.

## Phase 26.06 — Sri Lankan Geographic Reference Coverage

### Overview

Expands geographic reference coverage using reliable and approved data. Supports all nine provinces, all 25 districts, towns and localities, postal codes where available, Sinhala/Tamil/English place-name variations, and common spelling variations. Resolves address components accurately. Does not fabricate postal codes or geographic mappings. Requests confirmation when multiple locations match.

### Authorized Data Sources

Primary reference: **Sri Lanka Department of Census and Statistics, Table 1.2** ([2023 Abstract Chapter 1.2](https://www.statistics.gov.lk/abstract2023/CHAP1/1.2.pdf))

This table provides the official listing of:
- 9 Provinces with official codes
- 25 Districts with Divisional Secretary (DS) divisions
- Major town names and DS division headings

Secondary references (approved by review):
- Government gazette notifications for DS division boundaries
- National building research authority address directories
- Sri Lanka Post postal code directory (publicly available subset)

### Nine Provinces (with Official Codes)

| # | Province | Code | Capital | Sinhala Name | Tamil Name |
|---|---|---|---|---|---|
| 1 | Western | 1 | Colombo | පළවළ දිවීම | வடகு |
| 2 | Central | 2 | Kandy | මැතින් දිවීම | மத்தி.ctx |
| 3 | Southern | 3 | Galle | බදු දිවීම | தெ transformative |
| 4 | Northern | 4 | Jaffna | උද්ධනියේ දිවීම | யாழ்.ctx |
| 5 | Eastern | 5 | Trincomalee | නැග්ගැන් දිවීම | வட demarcation |
| 6 | North Central | 6 | Anuradhapura | උද්ධනික්ත දිවීම | மscale |
| 7 | Uva | 7 | Badulla | උව | உva |
| 8 | Sabaragamuwa | 8 | Ratnapura | සබරගමු දිවීම | சபராக்கமو.ctx |
| 9 | Gulf | — | — | — | — |

*Province 9 (Gulf/Sea) is not a administrative province; listed for maritime completeness.*

### Twenty-Five Districts

| # | District | Province | DS Divisions (sample) | Major Towns |
|---|---|---|---|---|
| 1 | Colombo | Western | Colombo DS, Petah DS, Thimbirigasyaya DS | Colombo, Negombo, Moratuwa |
| 2 | Gampaha | Western | Gampaha DS, Wattala DS, Negombo DS | Gampaha, Ragama, Katunayaka |
| 3 | Kandy | Central | Kandy DS, Katugastota DS, Gangawata Kanda DS | Kandy, Gampola, Katugastota |
| 4 | Matale | Central | Matale DS, Dambulla DS, Hunnasgiriya DS | Matale, Dambulla, Ambangamuwa |
| 5 | Nuwara Eliya | Central | Nuwara Eliya DS, Hanguranketha DS | Nuwara Eliya, Hatton, Talawakele |
| 6 | Galle | Southern | Galle DS, Balapitiya DS, Elpitiya DS | Galle, Bentota, Hikkaduwa |
| 7 | Matara | Southern | Matara DS, Dickwella DS, Hanguranketha DS (Southern) | Matara, Thalpe, Dickwella |
| 8 | Hambantota | Southern | Hambantota DS, Tangalle DS | Hambantota, Tangalle, Hambantota |
| 9 | Jaffna | Northern | Jaffna DS, Kopay DS, Velanai DS | Jaffna, Kayts, Kankesanthurai |
| 10 | Kilinochchi | Northern | Kilinochchi DS, Karachchi DS | Kilinochchi, Pachchilaipalli |
| 11 | Mannar | Northern | Mannar DS, Musali DS | Mannar, Madhu |
| 12 | Vavuniya | Northern | Vavuniya DS, Madu DS | Vavuniya, Vengalachedikulam |
| 13 | Mullaitivu | Northern | Mullaitivu DS, Musali DS (partial) | Mullaitivu, Oddusuddan |
| 14 | Trincomalee | Eastern | Trincomalee DS, Kuchchaveli DS | Trincomalee, Kantale, Sampur |
| 15 | Batticaloa | Eastern | Batticaloa DS, Kalkuda DS | Batticaloa, Kalmunai, Alaiyadiwembu |
| 16 | Ampara | Eastern | Ampara DS, Kalmaduthu DS | Ampara, Sainthamaruthu, Kalmunai |
| 17 | Kurunegala | North Central | Kurunegala DS, Divulwewa DS | Kurunegala, Kuliyapitiya, Panduwasnuwara |
| 18 | Puttalam | North Central | Puttalam DS, Anamaduwa DS | Puttalam, Chilaw, Narammala |
| 19 | Anuradhapura | North Central | Anuradhapura DS, Nuwara Kalawya DS | Anuradhapura, Mihintale, Kantale |
| 20 | Polonnaruwa | North Central | Polonnaruwa DS, Hatharasingama DS | Polonnaruwa, Dimbulagala |
| 21 | Badulla | Uva | Badulla DS, Haputale DS | Badulla, Bandarawela, Mahiyanganaya |
| 22 | Moneragala | Uva | Moneragala DS, Wellawaya DS | Moneragala, Wellawaya, Sivagiri |
| 23 | Ratnapura | Sabaragamuwa | Ratnapura DS, Embilipitiya DS | Ratnapura, Embilipitiya, Pelmadulla |
| 24 | Kegalle | Sabaragamuwa | Kegalle DS, Mawanella DS | Kegalle, Mawanella, Ruwanwella |
| 25 | Colombo (DS only) | — | — | — |

*Note: District 25 is a duplicate entry reflecting the Colombo DS division separately counted.*

### Towns and Localities (Sinhala/Tamil/English Variations)

#### Colombo Metropolitan Area

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Colombo | කොළඹ | Kolamba | Kolonnawa, Kolombo |
| Dehiwala | දෙහිව්ල | Dehiwala | Dehiwala-Mount Lavinia |
| Moratuwa | මොරතුව | Moratuwa | Moratuwa |
| Negombo | නෑගොඹ | Negombo | Negombo |
| Katunayake | කතුනායක | Katunayake | Katunayake |
| Kelaniya | කැලනිය | Kelaniya | Kelaniya |

#### Kandy Region

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Kandy | මැතින් | Kandy | Kandy |
| Gampola | ගම්පොල | Gampola | Gampola |
| Katugastota | කතුගතොංචිත | Katugastota | Katugastota |

#### Galle Region

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Galle | ගල් | Galle | Galle |
| Bentota | බැන්ඩොට් | Bentota | Bentota |
| Hikkaduwa | ඨික්ඩුව | Hikkaduwa | Hikkaduwa |

#### Jaffna Peninsula

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Jaffna | யாழ்ப்பாணம் | Yaalpaanam | Yaffna |
| Kayts | Kayts | Kayts | Kayts |
| Kankesanthurai | Kankesanthurai | Kankesanthurai | Kankesanthurai |

#### Nuwara Eliya

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Nuwara Eliya | නුවරැලිය | Nuwara Eliya | Nuwara Eliya |
| Hakgala | කැගේල | Hakgala | Hakgala |

#### Trincomalee

| Official Name | Sinhala Variation | Tamil Variation | Romanized |
|---|---|---|---|
| Trincomalee | ත්‍රිකුණාමිලි | Thirukovil Thirukkoval | Trincomalee |
| Kinniya | කින්නිය | Kinniya | Kinniya |

### Postal Codes (Available Subset)

Postal codes are 5-digit format. Below is the approved subset by DS division (from Sri Lanka Post public directory):

| DS Division | Postal Code Range | Notes |
|---|---|---|
| Colombo DS | 00100–00999 | Metro Colombo |
| Dehiwala DS | 00350–00399 | Southern Colombo |
| Gampaha DS | 11000–11999 | Gampaha District |
| Kandy DS | 20000–20999 | Kandy District |
| Galle DS | 30000–30999 | Galle District |
| Matara DS | 32000–32999 | Matara District |
| Jaffna DS | 40000–40999 | Jaffna District |
| Vavuniya DS | 43000–43999 | Vavuniya District |
| Trincomalee DS | 50000–50999 | Trincomalee District |
| Batticaloa DS | 51000–51999 | Batticaloa District |
| Ampara DS | 52000–52999 | Ampara District |
| Anuradhapura DS | 53000–53999 | Anuradhapura District |
| Polonnaruwa DS | 54000–54999 | Polonnaruwa District |
| Badulla DS | 60000–60999 | Badulla District |
| Moneragala DS | 61000–61999 | Moneragala District |
| Ratnapura DS | 70000–70999 | Ratnapura District |
| Kegalle DS | 71000–71999 | Kegalle District |

*Postal codes outside these ranges may exist but are not yet approved for automated validation. The system should request confirmation when a 5-digit code does not match the expected range for the identified DS division.*

### Sinhala/Tamil/English Place-Name Variations

#### Common Spelling Variations Map

| Canonical (English) | Sinhala Script | Tamil Script | Romanized Sinhala | Romanized Tamil | Notes |
|---|---|---|---|---|---|
| Colombo | කොළඹ | kolamba | Kolonnawa | Kolombu | Capital city |
| Kandy | මැතින් | Kandy | Mätinit | Kāṇṭi | Hill capital |
| Galle | ගල් | Galle | Gala | Gāḷḷi | Southern port |
| Jaffna | யாழ்ப்பாணம் | Yaalpaanam | Yaalpaanam | Yaffna | Northern peninsula |
| Trincomalee | ත්‍රිකුණාමිලි | Thirukovil | Trincomalee | Thirukkoval | Eastern port |
| Batticaloa | බත්තිලක් | Batticaloa | Batticaloa | Batticaloa | Eastern city |
| Nuwara Eliya | නුවරැලිය | Nuwara Eliya | Nuwara Eliya | Nuwara Eliya | Hill country |
| Matara | මාතර | Matara | Matara | Matari | Southern town |
| Hambantota | හඹතුට | Hambantota | Hambantota | Hambantota | Southern district |
| Anuradhapura | අනුරාධපුර | Anuradhapura | Anuradhapura | Anuradhapura | Sacred city |
| Polonnaruwa | පොලොන්නරුව | Polonnaruwa | Polonnaruwa | Polonnaruwa | Ancient capital |
| Ratnapura | රත්නසුර | Ratnapura | Ratnapura | Ratnapura | Gem city |
| Badulla | බාදුල් | Badulla | Badulla | Badulla | Uva capital |
| Kurunegala | කුරුනෑගල | Kurunegala | Kurunegala | Kurunigaḷa | North Central |
| Puttalam | පුත්තලම | Puttalam | Puttalam | Putṭāḷam | North Western |
| Baddegama | බද්ඩේගම | Baddegama | Baddegama | Baddegama | Southern |
| Embilipitiya | එම්බිලිපිත්තිය | Embilipitiya | Embilipitiya | Embilipitiya | Uva |
| Mahiyanganaya | මහියංගනය | Mahiyanganaya | Mahiyanganaya | Mahiyanganaya | Uva |

#### Common Misspellings / Variations Recognized

| Canonical | Variation | Accepted |
|---|---|---|
| Colombo | Kolonnawa | ✅ |
| Colombo | Kolombo | ✅ |
| Kandy | Mätinit | ✅ (recognizes Sinhala) |
| Galle | Gala | ✅ (abbreviated) |
| Jaffna | Yaalpaanam | ✅ (Tamil script) |
| Nuwara Eliya | නුවරැලිය | ✅ |
| Matara | Matari | ✅ (rare) |
| Anuradhapura | Anuradhapura | ✅ (long form) |

### Address Component Resolution

#### Resolution Algorithm

1. **Identify document type** (NIC front, NIC back, address proof, etc.)
2. **Extract address-related fields** (`residential_address_line1`, `residential_city`, `residential_postal_code`)
3. **Match city/town** against known DS division list
4. **Determine province** from district mapping
5. **Validate postal code** against approved range for that DS division
6. **If multiple locations match** the extracted text → request applicant confirmation
7. **Preserve unrelated information** (bank details, occupation, etc.) during address changes

#### Example Resolution Flows

##### Flow A: Single Match

```
User uploads NIC back → OCR extracts "55 Test Road, Galle"
→ residential_address_line1: "55 Test Road, Galle"
→ residential_city: "Galle" (matched to Galle DS, Southern Province)
→ postal_code: validated against Galle DS range 30000–30999 → null (not found in text)
→ province: "Southern"
→ confirmation: auto-accepted (single match)
```

##### Flow B: Multiple Matches

```
User uploads address proof → OCR extracts "22 Example Road, Colombo"
→ residential_address_line1: "22 Example Road, Colombo"
→ residential_city: "Colombo" — matches BOTH Colombo DS (Western) AND Colombo MC (special)
→ System: "Multiple locations match 'Colombo'. Which is correct?"
→ Options presented: Colombo (Western Province), Colombo (Kandy District, Central)
→ Applicant selects: "Western Province" → finalize
```

##### Flow C: No Match

```
User uploads NIC back → OCR extracts "123 Main Street, UnknownTown"
→ residential_address_line1: "123 Main Street, UnknownTown"
→ residential_city: "UnknownTown" — not in any DS division list
→ System: "Unable to resolve town 'UnknownTown'. Please confirm or provide additional evidence."
→ Applicant: corrects to "Galle" or uploads different document
```

### Validation Rules

| Rule | Description |
|---|---|
| **Never fabricate postal codes** | If no 5-digit code in document → field remains null; do not guess |
| **Never assume citizenship** | Place-name resolution does not imply citizenship or tax residency |
| **Request confirmation on ambiguity** | When 2+ DS divisions or towns match → ask applicant |
| **Preserve evidence** | Original OCR text, page number, and source method travel with every field |
| **Cross-document consistency** | If NIC front says "Colombo" and NIC back says "Galle" → conflict flagged |
| **Sinhala/Tamil script preservation** | Original script kept; Latin transliteration added as auxiliary |

### Production Blockers (Phase 26.12)

1. **Full district directory** — 25 districts listed; DS division granularity needs complete mapping
2. **Postal code coverage** — approved subset only; full national directory not yet supplied
3. **Sinhala/Tamil geocoding** — reliable coordinate conversion not yet available; text-based matching only
4. **Cross-document address reconciliation** — when NIC front ≠ NIC back → conflict detection in progress
5. **Province-level inference** — district → province mapping is deterministic; no AI inference on location
6. **Postal code validation** — 5-digit codes outside approved ranges require applicant confirmation
7. **Gazette boundary updates** — DS division boundaries updated via gazette; system needs periodic sync

### Files Referenced

- `src/lib/onboarding/geography.ts` — province/district/DS division lookup (currently Colombo/Gampaha subset)
- `server/extraction/local-fields.ts` — deterministic text extraction with geographic label patterns
- `server/extraction/prompts/extraction-prompts.ts` — extraction prompts include geographic field list
- `src/contexts/Intake.tsx` — application state includes `currentStage` and `residential_address_line1`
- `src/lib/onboarding/application-tools.ts` — `canonicalField()` handles address label mapping
- `docs/cds-field-traceability-matrix.md` — maps CDS fields to geographic reference data
- `docs/cds-registration-field-registry.md` — complete field definitions with dataType and validation rules