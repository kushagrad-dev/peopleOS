"""Populate only the local PeopleOS Demo account. Never overwrite existing records."""
import datetime
import getpass
import json
import ssl
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ORIGIN = "https://localhost:8443"
EMAIL = "demo@peopleos.test"
ROOT = Path(__file__).resolve().parents[1]
TEAMS = {
    "Engineering": [("Anika Rao", "Engineering Lead", 148000), ("Noah Brooks", "Developer", 95000),
                    ("Dev Shah", "Developer", 88000), ("Leah Chen", "QA Engineer", 82000)],
    "Design": [("Maya Roy", "Product Designer", 90000), ("Omar West", "UX Researcher", 84000)],
    "Operations": [("Aarav Mehta", "Operations Lead", 110000), ("Iris Bell", "HR Partner", 75000)],
    "Customer Success": [("Lina Park", "Account Manager", 86000), ("Sam Taylor", "Support Specialist", 62000)],
}
POLICIES = {
    "Demo · Annual leave": "Submit annual leave through the Leave page at least five working days ahead. For emergencies, contact your manager directly.",
    "Demo · Remote work": "Remote work is available two days each week with manager approval. Record your attendance as usual.",
    "Demo · Travel expenses": "Keep travel receipts and submit expenses to Operations within ten working days. Obtain approval before booking.",
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def main():
    company = str(uuid.UUID(sys.argv[1]))
    context = ssl.create_default_context(cafile=str(ROOT / ".env.local-stack/local.crt"))
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect(),
                                         urllib.request.HTTPSHandler(context=context))
    headers = {"Origin": ORIGIN, "Content-Type": "application/json"}

    def request(path, body=None, method=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(ORIGIN + "/api/" + path, data, headers, method=method)
        with client.open(req, timeout=15) as response:
            if path == "auth/login":
                headers["Cookie"] = response.headers["Set-Cookie"].split(";")[0]
            return json.loads(response.read() or b'{}')

    password = getpass.getpass() if sys.stdin.isatty() else sys.stdin.readline().rstrip("\n")
    login = request("auth/login", dict(tenantId=company, email=EMAIL, password=password))
    headers["Authorization"] = "Bearer " + login["accessToken"]
    try:
        overview = request("overview")
        if overview["workspace"] != "PeopleOS Demo" or overview["employees"] is None:
            sys.exit("Expected a local demo owner.")
        existing = {row["employeeCode"]: row for row in overview["directory"]}
        if any(not code.startswith("DEMO-") for code in existing):
            sys.exit("Workspace contains non-demo employees. Stopped.")
        departments = {row["name"]: row for row in request("departments")["departments"]}
        month = datetime.date.today().strftime("%Y-%m")
        salaries = {row["id"] for row in request("payroll/salaries?period=" + month)["employees"] if row["salary"]}
        index = 0
        for team, employees in TEAMS.items():
            department = departments.get(team) or request("departments", dict(name=team))["department"]
            for name, title, amount in employees:
                index += 1
                code = f"DEMO-{index:03}"
                employee = existing.get(code)
                if employee and employee["fullName"] != name:
                    sys.exit("Demo employee code already in use.")
                if not employee:
                    employee = request("employees", dict(employeeCode=code, fullName=name, jobTitle=title,
                        departmentId=department["id"], workEmail=f"person{index}@example.test",
                        joiningDate=f"2025-{index:02}-05"))["employee"]
                if employee["id"] not in salaries:
                    request("payroll/salaries/" + employee["id"], dict(effectiveMonth=month,
                        currency="INR", baseMinor=amount*100, allowanceMinor=500000, deductionMinor=200000), "PATCH")
        titles = {row["title"] for row in request("assistant/policies")["policies"]}
        for title, content in POLICIES.items():
            if title not in titles:
                request("assistant/policies", dict(title=title, content=content))
        print("Demo verified:", request("overview")["employees"], "employees. Salary month", month)
    finally:
        request("auth/logout", {})


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as error:
        sys.exit(f"Demo request failed at {error.url} with HTTP {error.code}.")
