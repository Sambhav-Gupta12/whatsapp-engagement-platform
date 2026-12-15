
import csv
import time
import uuid
import requests

from datetime import datetime, timezone
from getpass import getpass

BASE_URL = "http://127.0.0.1:3000/api/v1"
CSV_FILE = "load_test_customer_ids.csv"

ADMIN_TOKEN = getpass("Enter admin access token: ").strip()
SEGMENT_ID = input("Enter load test segment ID: ").strip()

uuid.UUID(SEGMENT_ID)

session = requests.Session()

session.headers.update({
    "Authorization": f"Bearer {ADMIN_TOKEN}",
    "Content-Type": "application/json"
})

with open(CSV_FILE, encoding="utf-8-sig") as file:
    customers = list(csv.DictReader(file))

# Validate all fixtures before making any changes.
assert len(customers) == 500, "Expected exactly 500 customers"

assert len({c["id"] for c in customers}) == 500, \
    "Duplicate customer IDs detected"

for customer in customers:
    uuid.UUID(customer["id"])

    assert customer["display_name"].startswith(
        "LoadTest500 Customer "
    ), "Unexpected customer name"

    assert customer["is_test"].strip().lower() in (
        "true", "t", "1"
    ), "Non-test customer detected"

successful = 0
failed = 0
failures = []

start = time.perf_counter()

for index, customer in enumerate(customers, start=1):

    customer_id = customer["id"]
    name = customer["display_name"]
    stage = "consent"

    try:
        consent_response = session.post(
            f"{BASE_URL}/customers/{customer_id}/consent",
            json={
                "decision": "granted",
                "source": "customer_request",
                "evidenceReference":
                    f"synthetic-load-test-{customer_id}",
                "occurredAt": datetime.now(
                    timezone.utc
                ).isoformat()
            },
            timeout=30
        )

        if consent_response.status_code != 201:
            raise RuntimeError(
                f"Consent: {consent_response.status_code} "
                f"{consent_response.text}"
            )

        stage = "segment"

        segment_response = session.put(
            f"{BASE_URL}/customers/{customer_id}/segments",
            json={
                "segmentIds": [SEGMENT_ID]
            },
            timeout=30
        )

        if segment_response.status_code != 200:
            raise RuntimeError(
                f"Segment: {segment_response.status_code} "
                f"{segment_response.text}"
            )

        successful += 1

        print(f"[{index}/500] SUCCESS: {name}")

    except Exception as error:
        failed += 1

        failures.append({
            "id": customer_id,
            "display_name": name,
            "failed_stage": stage,
            "error": str(error)
        })

        print(f"[{index}/500] FAILED: {name}: {error}")

        # Stop rather than repeatedly using an expired token.
        response = locals().get(
            "consent_response" if stage == "consent"
            else "segment_response"
        )

        if response is not None and response.status_code in (401, 403):
            print("Authorization failure. Stopping execution.")
            break

    time.sleep(0.1)

duration = time.perf_counter() - start

if failures:
    with open(
        "preparation_failures.csv",
        "w",
        newline="",
        encoding="utf-8"
    ) as file:

        writer = csv.DictWriter(
            file,
            fieldnames=[
                "id",
                "display_name",
                "failed_stage",
                "error"
            ]
        )

        writer.writeheader()
        writer.writerows(failures)

print("\n========== PREPARATION RESULTS ==========")
print(f"Total customers: {len(customers)}")
print(f"Successful: {successful}")
print(f"Failed: {failed}")
print(f"Unprocessed: {500 - successful - failed}")
print(f"Duration: {duration:.2f} seconds")
print("=========================================")
