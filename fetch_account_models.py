import os
import sys
import json
import asyncio

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")

from gemini_webapi import GeminiClient
from gemini_webapi.constants import AccountStatus

async def fetch_models():
    accounts_file = os.path.join(os.path.dirname(__file__), "accounts.json")
    if not os.path.isfile(accounts_file):
        print(json.dumps({"error": "accounts.json not found"}))
        return

    with open(accounts_file, "r", encoding="utf-8") as f:
        accounts = json.load(f)

    if not accounts:
        print(json.dumps({"error": "No accounts found in accounts.json"}))
        return

    acc = accounts[0]
    psid = acc.get("cookies", {}).get("__Secure-1PSID", "")
    psidts = acc.get("cookies", {}).get("__Secure-1PSIDTS", "")

    client = GeminiClient(secure_1psid=psid, secure_1psidts=psidts)
    await client.init()

    auth_status = client.account_status.name if hasattr(client, "account_status") else "UNKNOWN"
    models_list = client.list_models() or []

    result = {
        "account": acc.get("email"),
        "status": auth_status,
        "authenticated": client.account_status == AccountStatus.AVAILABLE,
        "models": []
    }

    for m in models_list:
        result["models"].append({
            "id": m.model_name or m.model_id,
            "model_id": m.model_id,
            "display_name": m.display_name,
            "description": m.description,
            "advanced_only": getattr(m, "advanced_only", False),
            "is_available": getattr(m, "is_available", True),
            "aliases": getattr(m, "aliases", [])
        })

    # Quotas if present
    if hasattr(client, "quotas") and client.quotas:
        result["quotas"] = str(client.quotas)

    print(json.dumps(result, indent=2, ensure_ascii=False))

if __name__ == "__main__":
    asyncio.run(fetch_models())
