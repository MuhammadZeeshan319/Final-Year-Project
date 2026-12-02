# Entry-rule verification log

Sourced: 2026-10-23. Code: `backend/career_extra.py` (`SRC`, `RULES`) and `backend/career_bank.py` (groups, tests).

**Policy.** Where a regulator sets the rule (PM&DC, PEC, NCEAC/HEC, PCP, PNMC), the regulator's figure is used.
Where only universities set it, the **lowest** minimum found on an official university page is used, and the
UI says "university-set, some ask more", so the tool never wrongly rules a student out.

**Status.** Every rule below has a source. None is marked verified yet: `rule_verified` stays `None` and the UI
shows "(not yet checked by team)". A team member should open each link, confirm the quoted rule, and then add the
date and their name in the "Checked" column. After that, `rule_verified` can be set in `career_extra.py`.

| Programs | Min % | Group rule | Basis | Source (what it says) | Checked |
|---|---|---|---|---|---|
| MBBS, BDS | 60 | Pre-Medical (Biology and Chemistry compulsory, plus Physics or Maths) + MDCAT | Regulator | [PM&DC Admissions Regulations 2025, Reg. 3(1)](https://www.pmdc.pk/Documents/Others/Admissions%20Regulations-2025.pdf): MDCAT passed, HSSC at least 60%. Merit: MDCAT 50%, FSc 40%, SSC 10% | |
| BE EE, ME, CE, ChemE, Mechatronics | 60 | Pre-Engineering + entrance test. ICS (Physics+Maths+CS) conditional **only for EE** (electronics, telecom and computer-related streams) | Regulator | [PEC Regulations for Engineering Education, Art. 2(a)(i)/(b), SRO 1606(I)/2021](https://www.pec.org.pk/wp-content/uploads/2022/11/REGULATIONS-FOR-ENGG-EDU.pdf) | |
| BS CS, SE, AI, DS, Cyber, IT | 50 | Maths required; students without Maths take 6 credits of deficiency Maths | Regulator | [NCEAC/HEC Admission Criteria](https://nceac.org.pk/Documents/Alerts/AlertDocuments/Admission%20Criteria.pdf) | |
| Pharm-D | 60 | Pre-Medical | Regulator | [Pharmacy Council of Pakistan](https://pcpisb.gov.pk/) | |
| BSN (Generic) | 50 | Pre-Medical (Physics, Chemistry, Biology) | Regulator | [PNMC admission criteria](https://pnmc.gov.pk/admission-criteria/), [PNMC degree programs](https://pnmc.pk/degree-programs/) | |
| B.Arch | 60 (was 50) | Pre-Eng / ICS; FA conditional; aptitude test | University | [UET Lahore admissions](https://admission.uet.edu.pk/program/1): 60% for Engineering and Architecture | |
| DPT | 60 | Pre-Medical | University | [Riphah DPT](https://riphah.edu.pk/programs/detail/?p=68) | |
| BS MLT, Human Nutrition | 45 (was 50) | Pre-Medical | University | [University of Haripur eligibility](https://www.uoh.edu.pk/admissions/eligibility) | |
| LLB (5 years) | 45 | Any group + HEC LAT | University | [UMT LLB](https://slp.umt.edu.pk/programs/llb.aspx). LAT pass mark (commonly 50%): no official HEC page found | |
| All other BS programs | 45 | as in `career_bank.py` | Typical | HEC sets **no** general first-year minimum. The 45% in the HEC Undergraduate Policy 2023 is for 5th-semester entry, so it is not cited as a first-year rule | |

## Changes made from the earlier draft values
- BE Mechanical, Civil and Mechatronics: the ICS conditional route was removed, because PEC allows Physics+Maths+CS only for computer-related, electronics, telecom and avionics engineering. EE keeps it, with a note.
- B.Arch minimum changed from 50% to 60% (UET).
- MLT and Nutrition minimum changed from 50% to 45% (lowest official figure found).
- MBBS and BDS notes now say that Biology and Chemistry are compulsory (PM&DC).

## Still not verified
- The program **descriptions** in `backend/knowledge/programs/*.md` (summary, subjects, careers) are still drafts. Their `source:` line says so, and `verified:` is empty.
- MDCAT pass marks, which are not in the PM&DC 2025 regulations document.
- The LAT pass mark.
