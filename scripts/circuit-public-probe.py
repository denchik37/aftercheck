#!/usr/bin/env python3
"""Finite public contract/registration observation. Never link, exchange or trade.

No authorization headers, cookies, redirect following, retries or raw response
logging. The output is a sanitized observation, not completed linking evidence.
"""
import base64
import hashlib
import json
import os
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


opener = urllib.request.build_opener(NoRedirect())
known_errors = {"invalid_client", "unauthorized_client", "invalid_request", "invalid_redirect_uri",
                "redirect_uri_mismatch", "access_denied", "invalid_scope", "unsupported_response_type"}
production = "https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked"
development = "http://127.0.0.1:4173/circuit/linked"


def get(url, maximum=16384):
    try:
        response = opener.open(urllib.request.Request(url, headers={
            "Accept": "text/plain,application/json,text/html", "User-Agent": "Aftercheck-public-qualification/1.0"}), timeout=12)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        body = response.read(maximum + 1)
        return response.status, response.headers.get("Location", ""), body[:maximum], len(body) > maximum


def authorize(client_id, redirect, label):
    verifier = secrets.token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    query = urllib.parse.urlencode({"response_type": "code", "client_id": client_id, "redirect_uri": redirect,
                                   "scope": "", "state": secrets.token_urlsafe(32), "code_challenge": challenge,
                                   "code_challenge_method": "S256"})
    result = {"case": label, "clientId": client_id, "redirectUri": redirect,
              "redirectFollowed": False, "tokenExchange": False}
    try:
        status, location, body, truncated = get("https://api.circuit.org/oauth/authorize?" + query)
        result.update(httpStatus=status, bodyTruncated=truncated)
        if location:
            target = urllib.parse.urlsplit(location)
            result["redirectClass"] = "circuit" if target.scheme == "https" and target.hostname in {
                "api.circuit.org", "app.circuit.org", "circuit.org"} else "registered_return" if (
                    target.scheme + "://" + target.netloc + target.path) == redirect else "other"
            error = urllib.parse.parse_qs(target.query).get("error", [None])[0]
            if error in known_errors:
                result["oauthError"] = error
        try:
            parsed = json.loads(body)
            if isinstance(parsed, dict) and parsed.get("error") in known_errors:
                result["oauthError"] = parsed["error"]
        except (ValueError, TypeError):
            pass
    except Exception as error:
        result["transportFailure"] = type(error).__name__
    return result


def public_source(url):
    result = {"url": url, "authenticated": False}
    try:
        status, _, body, truncated = get(url, 2_000_000)
        result.update(httpStatus=status, bodyTruncated=truncated)
        if status == 200 and not truncated:
            result.update(bytes=len(body), sha256=hashlib.sha256(body).hexdigest())
            text = body.decode("utf-8", "strict")
            if url.endswith("sdk.d.ts"):
                result["documentedSymbolsPresent"] = {name: name in text for name in [
                    "processId", "eventId", "agentId", "defineAgent", "agent(", "log(", "stop(", "swaps", "quote"]}
            if url.endswith("capabilities.json"):
                value = json.loads(text)
                result["jsonObject"] = isinstance(value, dict)
                result["topLevelFieldCount"] = len(value) if isinstance(value, dict) else None
            if url.endswith("partner-openapi.gen.json"):
                value = json.loads(text)
                result["version"] = value.get("info", {}).get("version")
                result["matchesQualifiedDigest"] = result["sha256"] == "16f238551bb96d0fc807f589f7103c7f28cce4058199346dcd3478e74b3c1746"
    except Exception as error:
        result["transportFailure"] = type(error).__name__
    return result


if __name__ == "__main__":
    source_sha = os.environ.get("GITHUB_SHA", "")
    result = {"schemaVersion": "aftercheck.circuit-public-probe.v1",
              "sourceSha": source_sha if re.fullmatch(r"[0-9a-f]{40}", source_sha) else None,
              "observedAt": datetime.now(timezone.utc).isoformat(),
              "authorization": [authorize("control-tower", development, "registered_development"),
                                authorize("control-tower-prod1", production, "registered_production"),
                                authorize("control-tower", production, "development_client_production_return_control"),
                                authorize("control-tower-prod1", development, "production_client_development_return_control"),
                                authorize("invalid-check-" + secrets.token_hex(8), production, "invalid_client_control")],
              "publicSources": [public_source(url) for url in [
                  "https://docs.circuit.org/partner-openapi.gen.json", "https://api.circuit.org/dev/sdk.d.ts",
                  "https://api.circuit.org/dev/capabilities.json", "https://circuit.org/partners/circuit.ts"]],
              "unauthenticatedRequestLimit": 9, "authenticatedRequests": 0, "paperStarts": 0,
              "limitations": ["Entry acceptance is not completed authorization or code exchange.",
                              "Source availability and symbol presence do not qualify SDK behavior."]}
    output = Path("output/circuit-public-probe")
    output.mkdir(parents=True, exist_ok=True)
    (output / "observation.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, sort_keys=True))
