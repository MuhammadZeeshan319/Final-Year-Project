"""
Minimum intermediate marks per program, each WITH ITS SOURCE (sourced 2026-10-23, see reports/verification_log.md).

Policy: where a regulator sets the rule (PM&DC, PEC, NCEAC/HEC, PCP, PNMC) its figure is used; where only
universities set it, the LOWEST minimum found on an official university page is used, so the tool never wrongly
rules a student out - many universities ask more. "rule_verified" stays empty until a team member checks the source.

This module has no imports from the rest of the backend: career_bank.py merges entry_rule(pid) into each program
when PROGRAMS is defined, so every program has its rule no matter which module is imported first.
"""

SRC = {  # source key -> (basis, text, url)
    "pmdc": ("regulator", "PM&DC Medical and Dental Undergraduate Education (Admissions, Curriculum and Conduct) "
             "Policy and Regulations 2025, Reg. 3(1): MDCAT passed, HSSC >= 60%, Biology and Chemistry compulsory",
             "https://www.pmdc.pk/Documents/Others/Admissions%20Regulations-2025.pdf"),
    "pec": ("regulator", "PEC Regulations for Engineering Education (amended to SRO 1606(I)/2021), Art. 2: HSSC "
            "Pre-Engineering >= 60% + entrance test; Physics+Maths+Computer Science allowed only for computer-related, "
            "electronics, telecom and avionics engineering",
            "https://www.pec.org.pk/wp-content/uploads/2022/11/REGULATIONS-FOR-ENGG-EDU.pdf"),
    "nceac": ("regulator", "NCEAC/HEC admission criteria for BS Computing: >= 50% with Mathematics; without "
              "Mathematics, 6 credits of deficiency Mathematics in the first year",
              "https://nceac.org.pk/Documents/Alerts/AlertDocuments/Admission%20Criteria.pdf"),
    "pcp": ("regulator", "Pharmacy Council of Pakistan: Pharm-D requires F.Sc Pre-Medical or equivalent >= 60%",
            "https://pcpisb.gov.pk/"),
    "pnmc": ("regulator", "Pakistan Nursing & Midwifery Council: Generic BSN requires F.Sc Pre-Medical >= 50% "
             "(Physics, Chemistry, Biology)", "https://pnmc.gov.pk/admission-criteria/"),
    "uet": ("university", "UET Lahore admissions: 60% in intermediate for Engineering and Architecture (university-set)",
            "https://admission.uet.edu.pk/program/1"),
    "riphah": ("university", "Riphah International University DPT: minimum 60% in intermediate with pre-medical "
               "subjects (university-set; others ask 60-70%)", "https://riphah.edu.pk/programs/detail/?p=68"),
    "uoh": ("university", "University of Haripur eligibility: 45% for MLT and Human Nutrition (university-set; "
            "other universities ask 50-60%)", "https://www.uoh.edu.pk/admissions/eligibility"),
    "umt_llb": ("university", "UMT LLB: intermediate >= 45% plus the HEC Law Admission Test (LAT); some universities "
                "ask 50-55%", "https://slp.umt.edu.pk/programs/llb.aspx"),
    "typical": ("typical", "Typical university minimum for BS programs (45%). HEC sets no general first-year minimum; "
                "each university sets its own", None),
}
RULES = {  # program -> (minimum %, source key); programs not listed use DEFAULT
    "mbbs": (60, "pmdc"), "bds": (60, "pmdc"), "pharmd": (60, "pcp"), "bsn": (50, "pnmc"),
    "dpt": (60, "riphah"), "mlt": (45, "uoh"), "nutrition": (45, "uoh"),
    "ee": (60, "pec"), "me": (60, "pec"), "ce": (60, "pec"), "che": (60, "pec"), "mte": (60, "pec"),
    "arch": (60, "uet"),
    "bscs": (50, "nceac"), "bsse": (50, "nceac"), "bsai": (50, "nceac"), "bsds": (50, "nceac"),
    "bscyber": (50, "nceac"), "bsit": (50, "nceac"),
    "llb": (45, "umt_llb"),
}
DEFAULT = (45, "typical")
RULES_SOURCED = "2026-10-23"


def entry_rule(program_id):
    """The fields career_bank.PROGRAMS carries for one program's minimum-marks rule."""
    pct, key = RULES.get(program_id, DEFAULT)
    basis, text, url = SRC[key]
    return {"min_pct": pct, "rule_basis": basis, "rule_source": text, "rule_url": url,
            "rule_sourced": RULES_SOURCED, "rule_verified": None}  # verified: set after a team member checks
