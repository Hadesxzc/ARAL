"""
Build the reference files that both the survey simulation and the ARAL app read.

Outputs (backend/data/reference/):
  programs.json      the 30 covered programs, discipline group, CMO reference
  competencies.json  CMO common outcomes, program-specific outcomes, WEF emerging skills
  occupations.json   prototype PSOC 2022 unit groups, linked O*NET occupations, tasks with
                     Eloundou et al. exposure labels, example titles for the search index
  mapping_log.json   every O*NET -> PSOC link, with disputed links and their alternative
  catalog.json       curated course catalog, each entry tagged with the competencies it addresses

Sources:
  data/raw/full_labelset.tsv  task-level labels from Eloundou et al. (O*NET 27.2 tasks)
  data/raw/occ_level.csv      occupation-level scores published by Eloundou et al.
  data/ched_cmos.json         program-specific outcomes (CMO references still to be verified)

Run:  python -m pipeline.reference   (from backend/)
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import quote_plus

import pandas as pd

BACKEND = Path(__file__).resolve().parents[1]
RAW = BACKEND / "data" / "raw"
OUT = BACKEND / "data" / "reference"

MAX_TASKS_PER_OCCUPATION = 14

# --------------------------------------------------------------------------------------
# Programs. The proposal selects the 30 programs with the most graduates from a CHED data
# request. Until that list arrives, the prototype uses this provisional list.
# --------------------------------------------------------------------------------------
DISCIPLINE = {
    "BS Accountancy": "Business",
    "BS Business Administration": "Business",
    "BS Marketing Management": "Business",
    "BS Information Technology": "ICT",
    "BS Computer Science": "ICT",
    "BS Computer Engineering": "Engineering and architecture",
    "Bachelor of Elementary Education": "Education",
    "Bachelor of Secondary Education": "Education",
    "BS Nursing": "Health",
    "BS Pharmacy": "Health",
    "BS Medical Technology": "Health",
    "BS Physical Therapy": "Health",
    "BS Psychology": "Social sciences and communication",
    "BS Social Work": "Social sciences and communication",
    "AB Communication": "Social sciences and communication",
    "BS Tourism Management": "Tourism and hospitality",
    "BS Hospitality Management": "Tourism and hospitality",
    "BS Civil Engineering": "Engineering and architecture",
    "BS Electrical Engineering": "Engineering and architecture",
    "BS Mechanical Engineering": "Engineering and architecture",
    "BS Electronics Engineering": "Engineering and architecture",
    "BS Industrial Engineering": "Engineering and architecture",
    "BS Chemical Engineering": "Engineering and architecture",
    "BS Architecture": "Engineering and architecture",
    "BS Criminology": "Criminology and law",
    "BS Legal Management": "Criminology and law",
    "BS Agriculture": "Natural and agricultural sciences",
    "BS Environmental Science": "Natural and agricultural sciences",
    "BS Food Technology": "Natural and agricultural sciences",
    "BS Biology": "Natural and agricultural sciences",
}

# --------------------------------------------------------------------------------------
# Competencies shared by every checklist
# --------------------------------------------------------------------------------------
# CMO outcomes common to all baccalaureate programs, rewritten as can-do statements.
# Outcomes that name two competencies are split, as the proposal requires.
COMMON = [
    ("common_field_developments", "Discuss the latest developments in my field of practice"),
    ("common_comm_english", "Communicate effectively in English, orally and in writing"),
    ("common_comm_filipino", "Communicate effectively in Filipino, orally and in writing"),
    ("common_multidisciplinary_teams", "Work effectively in multidisciplinary and multicultural teams"),
    ("common_work_independently", "Work effectively on my own"),
    ("common_ethical_responsibility", "Act on my professional, social, and ethical responsibilities"),
    ("common_filipino_heritage", "Preserve and promote Filipino historical and cultural heritage"),
]

# World Economic Forum, Future of Jobs Report 2025: the 10 skills expected to grow fastest
# in importance from 2025 to 2030.
EMERGING = [
    ("wef_ai_big_data", "AI and big data", "Use AI tools and work with large datasets"),
    ("wef_networks_cybersecurity", "Networks and cybersecurity", "Keep systems, accounts, and data secure"),
    ("wef_tech_literacy", "Technological literacy", "Learn and use new digital tools for my work"),
    ("wef_creative_thinking", "Creative thinking", "Come up with original ideas and approaches"),
    ("wef_resilience", "Resilience, flexibility, and agility", "Adapt when plans, tools, or roles change"),
    ("wef_curiosity", "Curiosity and lifelong learning", "Keep learning new things on my own"),
    ("wef_leadership", "Leadership and social influence", "Lead others and persuade people"),
    ("wef_talent_management", "Talent management", "Coach, develop, and manage people"),
    ("wef_analytical_thinking", "Analytical thinking", "Break down problems and reason from evidence"),
    ("wef_environmental_stewardship", "Environmental stewardship", "Act to reduce environmental harm in my work"),
]

# --------------------------------------------------------------------------------------
# PSOC 2022 unit groups in the prototype (a subset of the 456). Codes follow ISCO-08,
# which PSOC adopts with national modifications; each code is to be checked against the
# PSA list during Dataset Construction.
# --------------------------------------------------------------------------------------
MAJOR = {
    "2": "Professionals",
    "3": "Technicians and associate professionals",
    "4": "Clerical support workers",
    "5": "Service and sales workers",
}
SUB_MAJOR = {
    "21": "Science and engineering professionals",
    "22": "Health professionals",
    "23": "Teaching professionals",
    "24": "Business and administration professionals",
    "25": "Information and communications technology professionals",
    "26": "Legal, social and cultural professionals",
    "31": "Science and engineering associate professionals",
    "32": "Health associate professionals",
    "33": "Business and administration associate professionals",
    "34": "Legal, social, cultural and related associate professionals",
    "35": "Information and communications technicians",
    "41": "General and keyboard clerks",
    "42": "Customer services clerks",
    "43": "Numerical and material recording clerks",
    "51": "Personal service workers",
    "52": "Sales workers",
    "54": "Protective services workers",
}

# code, title, linked O*NET-SOC codes, example titles used in the search index
UNIT_GROUPS: list[tuple[str, str, list[str], list[str]]] = [
    ("2131", "Biologists, botanists, zoologists and related professionals", ["19-1029.04"],
     ["biologist", "research biologist", "wildlife biologist", "marine biologist"]),
    ("2132", "Farming, forestry and fisheries advisers", ["19-1013.00"],
     ["agriculturist", "agricultural extension worker", "farm adviser", "agronomist", "soil scientist"]),
    ("2133", "Environmental protection professionals", ["19-2041.00"],
     ["environmental scientist", "environmental officer", "pollution control officer", "EMB specialist"]),
    ("2141", "Industrial and production engineers", ["17-2112.00"],
     ["industrial engineer", "process engineer", "production engineer", "quality engineer"]),
    ("2142", "Civil engineers", ["17-2051.00"],
     ["civil engineer", "site engineer", "structural engineer", "project engineer DPWH"]),
    ("2144", "Mechanical engineers", ["17-2141.00"],
     ["mechanical engineer", "plant engineer", "HVAC engineer", "maintenance engineer"]),
    ("2145", "Chemical engineers", ["17-2041.00", "19-1012.00"],
     ["chemical engineer", "process chemist", "food technologist", "product development technologist"]),
    ("2151", "Electrical engineers", ["17-2071.00"],
     ["electrical engineer", "power engineer", "substation engineer"]),
    ("2152", "Electronics engineers", ["17-2072.00", "17-2061.00"],
     ["electronics engineer", "ECE", "hardware engineer", "test engineer semiconductor"]),
    ("2161", "Building architects", ["17-1011.00"],
     ["architect", "junior architect", "design architect"]),
    ("2166", "Graphic and multimedia designers", ["27-1024.00"],
     ["graphic designer", "multimedia artist", "layout artist"]),
    ("2221", "Nursing professionals", ["29-1141.00"],
     ["nurse", "staff nurse", "registered nurse", "ward nurse", "public health nurse"]),
    ("2262", "Pharmacists", ["29-1051.00"],
     ["pharmacist", "hospital pharmacist", "retail pharmacist"]),
    ("2264", "Physiotherapists", ["29-1123.00"],
     ["physical therapist", "physiotherapist", "rehab therapist"]),
    ("2330", "Secondary education teachers", ["25-2031.00"],
     ["high school teacher", "secondary teacher", "senior high school teacher", "teacher I"]),
    ("2341", "Primary school teachers", ["25-2021.00"],
     ["elementary teacher", "grade school teacher", "primary teacher"]),
    ("2351", "Education methods specialists", ["25-9031.00"],
     ["curriculum developer", "instructional designer", "education program specialist"]),
    ("2411", "Accountants", ["13-2011.00"],
     ["accountant", "CPA", "staff accountant", "auditor", "tax accountant", "audit associate"]),
    ("2413", "Financial analysts", ["13-2051.00"],
     ["financial analyst", "investment analyst", "credit analyst"]),
    ("2421", "Management and organization analysts", ["13-1111.00"],
     ["management analyst", "business analyst", "management consultant", "operations analyst"]),
    ("2423", "Personnel and careers professionals", ["13-1071.00", "21-1012.00"],
     ["HR specialist", "recruiter", "HR assistant", "talent acquisition specialist", "guidance counselor",
      "career counselor"]),
    ("2431", "Advertising and marketing professionals", ["13-1161.00"],
     ["marketing specialist", "marketing officer", "market research analyst", "digital marketing specialist",
      "brand associate"]),
    ("2432", "Public relations professionals", ["27-3031.00"],
     ["PR specialist", "communications officer", "public information officer", "corporate communications"]),
    ("2511", "Systems analysts", ["15-1211.00"],
     ["systems analyst", "IT business analyst", "business systems analyst"]),
    ("2512", "Software developers", ["15-1252.00"],
     ["software developer", "software engineer", "backend developer", "full stack developer"]),
    ("2513", "Web and multimedia developers", ["15-1254.00"],
     ["web developer", "frontend developer", "web designer", "WordPress developer"]),
    ("2514", "Applications programmers", ["15-1251.00"],
     ["programmer", "computer programmer", "junior programmer", "application developer"]),
    ("2521", "Database designers and administrators", ["15-1242.00"],
     ["database administrator", "DBA", "data engineer"]),
    ("2522", "Systems administrators", ["15-1244.00"],
     ["system administrator", "network administrator", "IT administrator"]),
    ("2529", "Database and network professionals not elsewhere classified", ["15-1212.00"],
     ["information security analyst", "cybersecurity analyst", "SOC analyst"]),
    ("2634", "Psychologists", ["19-3032.00"],
     ["psychologist", "psychometrician", "industrial psychologist", "OD specialist"]),
    ("2635", "Social work and counselling professionals", ["21-1021.00"],
     ["social worker", "registered social worker", "DSWD social worker", "case manager"]),
    ("2642", "Journalists", ["27-3023.00"],
     ["journalist", "reporter", "news writer", "correspondent"]),
    ("3141", "Life science technicians (excluding medical)", ["19-4021.00"],
     ["laboratory technician", "research assistant biology", "lab aide"]),
    ("3142", "Agricultural technicians", ["19-4012.00"],
     ["agricultural technician", "farm technician", "agricultural technologist"]),
    ("3212", "Medical and pathology laboratory technicians", ["29-2011.00"],
     ["medical technologist", "medtech", "laboratory technologist", "clinical laboratory scientist"]),
    ("3213", "Pharmaceutical technicians and assistants", ["29-2052.00"],
     ["pharmacy assistant", "pharmacy technician", "pharmacy aide"]),
    ("3322", "Commercial sales representatives", ["41-4012.00"],
     ["sales representative", "account executive", "sales agent", "medical representative"]),
    ("3355", "Police inspectors and detectives", ["33-3021.00"],
     ["police investigator", "detective", "criminal investigator", "NBI agent"]),
    ("3411", "Legal and related associate professionals", ["23-2011.00"],
     ["paralegal", "legal assistant", "legal researcher", "law clerk"]),
    ("3412", "Social work associate professionals", ["21-1093.00"],
     ["social welfare assistant", "community worker", "case aide"]),
    ("3434", "Chefs", ["35-1011.00"],
     ["chef", "sous chef", "head cook", "kitchen supervisor"]),
    ("3512", "Information and communications technology user support technicians", ["15-1232.00"],
     ["IT support", "help desk technician", "technical support specialist", "desktop support"]),
    ("4110", "General office clerks", ["43-9061.00"],
     ["office clerk", "admin staff", "administrative assistant", "clerk", "encoder", "data encoder"]),
    ("4120", "Secretaries (general)", ["43-6014.00"],
     ["secretary", "executive assistant", "office secretary"]),
    ("4211", "Bank tellers and related clerks", ["43-3071.00"],
     ["bank teller", "teller", "cashier bank", "new accounts clerk"]),
    ("4221", "Travel consultants and clerks", ["41-3041.00"],
     ["travel agent", "travel consultant", "ticketing agent", "reservations agent"]),
    ("4222", "Contact centre information clerks", ["43-4051.00"],
     ["call center agent", "customer service representative", "CSR", "BPO agent", "chat support",
      "technical support representative", "customer care associate"]),
    ("4224", "Hotel receptionists", ["43-4081.00"],
     ["front desk agent", "hotel receptionist", "front office associate", "guest service agent"]),
    ("4226", "Receptionists (general)", ["43-4171.00"],
     ["receptionist", "front desk officer", "information clerk"]),
    ("4311", "Accounting and bookkeeping clerks", ["43-3031.00"],
     ["bookkeeper", "accounting clerk", "accounts payable clerk", "billing clerk", "payroll clerk"]),
    ("5131", "Waiters", ["35-3031.00"],
     ["waiter", "server", "food server", "F&B attendant", "banquet server"]),
    ("5223", "Shop sales assistants", ["41-2031.00"],
     ["sales associate", "sales clerk", "store assistant", "retail associate"]),
    ("5244", "Contact centre salespersons", ["41-9041.00"],
     ["telemarketer", "telesales agent", "outbound sales agent"]),
    ("5412", "Police officers", ["33-3051.00"],
     ["police officer", "patrolman", "PNP officer", "police patrol officer"]),
]

# Links where a step of the crosswalk chain was one-to-many and the closest match had to be
# chosen. The proposal reruns the scores with the alternative as a sensitivity check.
DISPUTED = {
    ("19-1012.00", "2145"): "2131",
    ("21-1012.00", "2423"): "2359",
    ("19-1013.00", "2132"): "2131",
    ("17-2061.00", "2152"): "2523",
}

# Simulation only: which occupations graduates of each program report. The real values come
# from the survey. Weights are relative; an off-field share is added for every program.
PROGRAM_OCCUPATIONS: dict[str, dict[str, float]] = {
    "BS Accountancy": {"2411": 5, "4311": 3, "2413": 1, "4211": 1},
    "BS Business Administration": {"2421": 2, "2423": 2, "2431": 2, "4110": 2, "3322": 2, "4211": 1},
    "BS Marketing Management": {"2431": 4, "3322": 3, "5223": 1, "5244": 1, "2432": 1},
    "BS Information Technology": {"3512": 3, "2514": 2, "2513": 2, "2522": 2, "2529": 1},
    "BS Computer Science": {"2512": 4, "2514": 2, "2511": 2, "2521": 1, "3512": 1},
    "BS Computer Engineering": {"2152": 3, "2512": 2, "2522": 2, "3512": 2},
    "Bachelor of Elementary Education": {"2341": 8, "2351": 1},
    "Bachelor of Secondary Education": {"2330": 8, "2351": 1},
    "BS Nursing": {"2221": 9, "3212": 1},
    "BS Pharmacy": {"2262": 6, "3213": 2, "3322": 2},
    "BS Medical Technology": {"3212": 7, "3141": 2},
    "BS Physical Therapy": {"2264": 8, "2221": 1},
    "BS Psychology": {"2423": 4, "2634": 3, "2635": 1},
    "BS Social Work": {"2635": 6, "3412": 3},
    "AB Communication": {"2642": 3, "2432": 3, "2431": 2, "2166": 2},
    "BS Tourism Management": {"4221": 4, "4224": 3, "5131": 1},
    "BS Hospitality Management": {"4224": 3, "5131": 3, "3434": 3},
    "BS Civil Engineering": {"2142": 9},
    "BS Electrical Engineering": {"2151": 8, "2152": 1},
    "BS Mechanical Engineering": {"2144": 8, "2141": 1},
    "BS Electronics Engineering": {"2152": 7, "3512": 2},
    "BS Industrial Engineering": {"2141": 6, "2421": 2},
    "BS Chemical Engineering": {"2145": 7, "2133": 1},
    "BS Architecture": {"2161": 8, "2166": 1},
    "BS Criminology": {"5412": 6, "3355": 3},
    "BS Legal Management": {"3411": 6, "2421": 1, "2423": 1},
    "BS Agriculture": {"2132": 4, "3142": 4},
    "BS Environmental Science": {"2133": 7, "3141": 1},
    "BS Food Technology": {"2145": 6, "3141": 2},
    "BS Biology": {"3141": 4, "2131": 3, "3212": 2},
}
OFF_FIELD = {"4222": 0.09, "4110": 0.04, "5223": 0.02, "3322": 0.02}  # share of respondents


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


# --------------------------------------------------------------------------------------
# Course catalog. Curated entries carry verified links. For competencies the researchers
# have not curated yet, the builder adds provider-search entries marked as such.
# --------------------------------------------------------------------------------------
CURATED = [
    ("c-ai-everyone", "AI For Everyone", "Coursera (DeepLearning.AI)",
     "https://www.coursera.org/learn/ai-for-everyone", "Free to audit", ["wef_ai_big_data", "wef_tech_literacy"]),
    ("c-elements-ai", "Elements of AI", "University of Helsinki",
     "https://www.elementsofai.com/", "Free", ["wef_ai_big_data", "wef_curiosity"]),
    ("c-google-data", "Google Data Analytics Professional Certificate", "Coursera (Google)",
     "https://www.coursera.org/professional-certificates/google-data-analytics", "Paid, financial aid available",
     ["wef_ai_big_data", "wef_analytical_thinking"]),
    ("c-cisco-cyber", "Introduction to Cybersecurity", "Cisco Networking Academy",
     "https://www.netacad.com/courses/introduction-to-cybersecurity", "Free",
     ["wef_networks_cybersecurity", "wef_tech_literacy"]),
    ("c-google-cyber", "Google Cybersecurity Professional Certificate", "Coursera (Google)",
     "https://www.coursera.org/professional-certificates/google-cybersecurity", "Paid, financial aid available",
     ["wef_networks_cybersecurity"]),
    ("c-cs50", "CS50's Introduction to Computer Science", "edX (Harvard University)",
     "https://www.edx.org/learn/computer-science/harvard-university-cs50-s-introduction-to-computer-science",
     "Free to audit", ["wef_tech_literacy", "wef_analytical_thinking"]),
    ("c-creative", "Creative Thinking: Techniques and Tools for Success", "Coursera (Imperial College London)",
     "https://www.coursera.org/learn/creative-thinking-techniques-and-tools-for-success", "Free to audit",
     ["wef_creative_thinking"]),
    ("c-mindshift", "Mindshift: Break Through Obstacles to Learning", "Coursera (McMaster University)",
     "https://www.coursera.org/learn/mindshift", "Free to audit", ["wef_resilience", "wef_curiosity"]),
    ("c-learning", "Learning How to Learn", "Coursera (Deep Teaching Solutions)",
     "https://www.coursera.org/learn/learning-how-to-learn", "Free to audit",
     ["wef_curiosity", "common_field_developments"]),
    ("c-motivate", "Inspiring and Motivating Individuals", "Coursera (University of Michigan)",
     "https://www.coursera.org/learn/motivate-people-teams", "Free to audit",
     ["wef_leadership", "wef_talent_management"]),
    ("c-influence", "Influencing People", "Coursera (University of Michigan)",
     "https://www.coursera.org/learn/influencing-people", "Free to audit", ["wef_leadership"]),
    ("c-talent", "Managing Talent", "Coursera (University of Michigan)",
     "https://www.coursera.org/learn/managing-talent", "Free to audit", ["wef_talent_management"]),
    ("c-decisions", "Data-driven Decision Making", "Coursera (PwC)",
     "https://www.coursera.org/learn/decision-making", "Free to audit", ["wef_analytical_thinking"]),
    ("c-arguments", "Think Again I: How to Understand Arguments", "Coursera (Duke University)",
     "https://www.coursera.org/learn/understanding-arguments", "Free to audit",
     ["wef_analytical_thinking", "common_ethical_responsibility"]),
    ("c-sustain", "Introduction to Sustainability", "Coursera (University of Illinois)",
     "https://www.coursera.org/learn/sustainability", "Free to audit", ["wef_environmental_stewardship"]),
    ("c-teamwork", "Teamwork Skills: Communicating Effectively in Groups", "Coursera (University of Colorado Boulder)",
     "https://www.coursera.org/learn/teamwork-skills-effective-communication", "Free to audit",
     ["common_multidisciplinary_teams", "common_comm_english"]),
    ("c-biz-english", "Business English Communication Skills", "Coursera (University of Washington)",
     "https://www.coursera.org/specializations/business-english", "Free to audit",
     ["common_comm_english"]),
    ("c-tesda", "TESDA Online Program course list", "TESDA Online Program",
     "https://e-tesda.gov.ph/", "Free", ["wef_tech_literacy", "common_work_independently"]),
]


def search_entries(cid: str, label: str) -> list[dict]:
    q = quote_plus(label)
    return [
        {"id": f"s-coursera-{cid}", "title": f"Search Coursera for {label} courses", "provider": "Coursera",
         "url": f"https://www.coursera.org/search?query={q}", "cost": "Varies",
         "competencies": [cid], "curated": False},
        {"id": f"s-edx-{cid}", "title": f"Search edX for {label} courses", "provider": "edX",
         "url": f"https://www.edx.org/search?q={q}", "cost": "Varies",
         "competencies": [cid], "curated": False},
    ]


def build() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    labels = pd.read_csv(RAW / "full_labelset.tsv", sep="\t")
    occ_level = pd.read_csv(RAW / "occ_level.csv")
    cmos = json.loads((BACKEND / "data" / "ched_cmos.json").read_text(encoding="utf-8"))

    # Programs and competencies ---------------------------------------------------------
    programs, competencies = [], []
    for cid, label in COMMON:
        competencies.append({"id": cid, "label": label, "kind": "common", "programs": None})
    for cid, short, statement in EMERGING:
        competencies.append({"id": cid, "label": short, "statement": statement, "kind": "emerging",
                             "programs": None})
    for name, group in DISCIPLINE.items():
        pid = slug(name)
        data = cmos[name]
        programs.append({"id": pid, "name": name, "discipline_group": group,
                         "cmo_reference": data["cmo_reference"], "cmo_reference_verified": False})
        for s in data["skills"]:
            competencies.append({"id": s["id"], "label": s["label"], "statement": s["description"],
                                 "kind": "program", "programs": [pid]})

    # Occupations ------------------------------------------------------------------------
    by_code = labels.groupby("O*NET-SOC Code")
    eloundou_beta = occ_level.set_index("O*NET-SOC Code")["human_rating_beta"]
    occupations, mapping_log = [], []
    for code, title, onet_codes, examples in UNIT_GROUPS:
        tasks, onet_titles, published = [], [], []
        per_onet = max(4, MAX_TASKS_PER_OCCUPATION // len(onet_codes))
        for oc in onet_codes:
            g = by_code.get_group(oc).copy()
            onet_titles.append(g["Title"].iloc[0])
            published.append(float(eloundou_beta.get(oc, float("nan"))))
            g["core"] = (g["Task Type"] == "Core").astype(int)
            g = g.sort_values(["core", "Task ID"], ascending=[False, True]).head(per_onet)
            for _, r in g.iterrows():
                tasks.append({
                    "id": int(r["Task ID"]),
                    "onet": oc,
                    "text": r["Task"],
                    "label_human": r["human_exposure_agg"],
                    "label_gpt4": r["gpt4_exposure"],
                })
            mapping_log.append({
                "onet_code": oc, "onet_title": g["Title"].iloc[0], "psoc_code": code, "psoc_title": title,
                "disputed": (oc, code) in DISPUTED,
                "alternative_psoc": DISPUTED.get((oc, code)),
                "chain": "O*NET-SOC 2019 -> SOC 2018 -> SOC 2010 -> ISCO-08 -> PSOC 2022",
            })
        sm = code[:2]
        occupations.append({
            "code": code, "title": title,
            "sub_major": {"code": sm, "title": SUB_MAJOR[sm]},
            "major": {"code": code[0], "title": MAJOR[code[0]]},
            "onet": [{"code": c, "title": t} for c, t in zip(onet_codes, onet_titles)],
            "examples": examples,
            "eloundou_beta": round(sum(published) / len(published), 4),
            "tasks": tasks,
        })

    # Catalog ----------------------------------------------------------------------------
    catalog = [{"id": i, "title": t, "provider": p, "url": u, "cost": c, "competencies": tags, "curated": True}
               for i, t, p, u, c, tags in CURATED]
    curated_tags = {t for e in catalog for t in e["competencies"]}
    for comp in competencies:
        if comp["id"] not in curated_tags:
            catalog.extend(search_entries(comp["id"], comp["label"]))

    sim = {"program_occupations": {slug(k): v for k, v in PROGRAM_OCCUPATIONS.items()},
           "off_field": OFF_FIELD}

    files = {
        "programs.json": programs,
        "competencies.json": competencies,
        "occupations.json": occupations,
        "mapping_log.json": mapping_log,
        "catalog.json": catalog,
        "simulation_occupations.json": sim,
    }
    for fname, data in files.items():
        (OUT / fname).write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
    n_tasks = sum(len(o["tasks"]) for o in occupations)
    print(f"{len(programs)} programs, {len(competencies)} competencies, {len(occupations)} PSOC unit groups, "
          f"{n_tasks} tasks, {len(catalog)} catalog entries")


if __name__ == "__main__":
    build()
