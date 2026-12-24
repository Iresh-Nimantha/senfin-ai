# NIC decoding verification

The existing fixed-calendar decoder checks year, day code, future dates and calendar validity. It returns age, format and encoded sex. Printed dates and printed sex can be compared to derived values. The old suffix is retained without an eligibility claim.

The [Department for Registration of Persons FAQ](https://drp.gov.lk/en/faq.php) describes prefixing the century, inserting zero before the final four digits and dropping the letter on conversion. Phase 23 uses that transformation to recognize equivalent front and back identifiers without overwriting the printed original. No numerical validation or proof of authenticity is inferred from the final position. Existing calendar regression tests and a new equivalent-format test cover the component.
