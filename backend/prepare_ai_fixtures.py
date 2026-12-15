
import requests
import json
import time
import uuid
import hmac
import hashlib

from getpass import getpass

BASE_URL = "http://127.0.0.1:3000/api/v1"

TOKEN = getpass("Admin access token: ").strip()
APP_SECRET = getpass("Meta app secret: ").strip()

PHONE_ID = input(
    "WhatsApp phone number ID: "
).strip()

BUSINESS_ID = input(
    "WhatsApp business account ID: "
).strip()

HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "Content-Type": "application/json"
}

RUN_ID = uuid.uuid4().hex[:8]

FIXTURES = [
    ("pricing",
     "How much does the Premium Plan cost per month?"),

    ("features",
     "What features are included in the Basic Plan?"),

    ("purchase",
     "I want to subscribe to the Premium Plan today. "
     "How can I proceed?"),

    ("support",
     "I cannot access my dashboard. Can someone help me?"),

    ("complaint",
     "I paid yesterday but my subscription is still "
     "inactive. This is unacceptable."),

    ("refund",
     "I want a refund for my subscription."),

    ("followup",
     "I am interested, but please contact me next Monday."),

    ("greeting",
     "Hello, good morning!"),

    ("optout",
     "STOP"),

    ("ambiguous",
     "Maybe. I'm not sure yet."),

    ("hindi",
     "प्रीमियम प्लान की मासिक कीमत कितनी है?"),

    ("hinglish",
     "Premium plan ka monthly price kitna hai?")
]

results = []


def create_customer(name, phone):
    print(f"\nCreating customer: {name}")
    print(f"Phone: {phone}")

    response = requests.post(
        f"{BASE_URL}/customers",
        headers=HEADERS,
        json={
            "phone": phone,
            "displayName": name,
            "isTest": True
        },
        timeout=30
    )

    if response.status_code != 201:
        raise RuntimeError(
            f"Customer creation failed.\n"
            f"Name: {name}\n"
            f"Phone: {phone}\n"
            f"HTTP status: {response.status_code}\n"
            f"Response: {response.text}"
        )

    data = response.json()

    print("Customer creation response:")
    print(json.dumps(data, indent=2, ensure_ascii=False))

    customer_id = (
        data.get("id")
        or data.get("customerId")
        or (data.get("customer") or {}).get("id")
        or (data.get("data") or {}).get("id")
        or (data.get("data") or {}).get("customerId")
        or ((data.get("data") or {}).get("customer") or {}).get("id")
    )

    if not customer_id:
        raise RuntimeError(
            f"Customer created successfully, "
            f"but ID extraction failed.\n"
            f"Phone: {phone}\n"
            f"Response: {json.dumps(data, indent=2)}"
        )

    print(f"Customer ID: {customer_id}")

    return customer_id


def send_inbound(phone, text, message_id):
    payload = {
        "object": "whatsapp_business_account",
        "entry": [{
            "id": BUSINESS_ID,
            "changes": [{
                "field": "messages",
                "value": {
                    "messaging_product": "whatsapp",
                    "metadata": {
                        "phone_number_id": PHONE_ID
                    },
                    "messages": [{
                        "from": phone.lstrip("+"),
                        "id": message_id,
                        "timestamp": str(int(time.time())),
                        "type": "text",
                        "text": {
                            "body": text
                        }
                    }]
                }
            }]
        }]
    }

    raw_body = json.dumps(
        payload,
        ensure_ascii=False,
        separators=(",", ":")
    ).encode("utf-8")

    signature = hmac.new(
        APP_SECRET.encode("utf-8"),
        raw_body,
        hashlib.sha256
    ).hexdigest()

    response = requests.post(
        f"{BASE_URL}/webhooks/whatsapp",
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": f"sha256={signature}"
        },
        data=raw_body,
        timeout=30
    )

    if response.status_code != 200:
        raise RuntimeError(
            f"Webhook failed: "
            f"{response.status_code} {response.text}"
        )


def save_results():
    with open(
        f"ai_fixtures_{RUN_ID}.json",
        "w",
        encoding="utf-8"
    ) as file:
        json.dump(
            results,
            file,
            indent=2,
            ensure_ascii=False
        )

print("\n +13105550102, +13105550103, +13105550104, +13105550105, +13105550106, +13105550107, +13105550108, +13105550109, +13105550110, +13105550111, +13105550112, +13105550113:")

AVAILABLE_PHONES = json.loads(input().strip())

if not isinstance(AVAILABLE_PHONES, list):
    raise ValueError("Expected a JSON array of phone numbers.")

if len(AVAILABLE_PHONES) != len(FIXTURES):
    raise ValueError(
        f"Expected {len(FIXTURES)} phone numbers, "
        f"received {len(AVAILABLE_PHONES)}."
    )

if len(set(AVAILABLE_PHONES)) != len(AVAILABLE_PHONES):
    raise ValueError("Duplicate phone numbers in input.")


for index, (scenario, text) in enumerate(FIXTURES):
    phone = AVAILABLE_PHONES[index]

    name = f"AI Intent {scenario.title()} {RUN_ID}"

    customer_id = create_customer(name, phone)

    message_id = f"wamid.ai.{RUN_ID}.{scenario}"

    fixture = {
        "scenario": scenario,
        "customer_id": customer_id,
        "display_name": name,
        "phone": phone,
        "provider_message_id": message_id,
        "message": text,
        "webhook_accepted": False
    }

    results.append(fixture)
    save_results()

    send_inbound(phone, text, message_id)

    fixture["webhook_accepted"] = True
    save_results()

    print(f"Prepared: {scenario} | {customer_id}")

print("\nRun ID:", RUN_ID)
print(f"Fixtures prepared: {len(results)}/{len(FIXTURES)}")
print(f"Report: ai_fixtures_{RUN_ID}.json")
