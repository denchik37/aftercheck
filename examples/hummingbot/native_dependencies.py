#!/usr/bin/env python3
"""Inventory the actual metadata/licenses of the 122 optional pinned packages.

Run inside the isolated native Hummingbot Python environment. Only distributions
named in native-requirements.txt are read. The output contains no local absolute
paths, installation credentials or unrelated installed packages. It records
observed license metadata and file identities, not a redistribution assessment.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata as metadata
import json
from pathlib import Path
import platform
import re
import sys
from urllib.parse import urlparse


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def safe_public_url(value):
    try:
        parsed = urlparse(value)
        if (parsed.scheme in ("http", "https") and parsed.hostname and not parsed.username and
                not parsed.password and not parsed.query and not re.search(r"[\x00-\x20]", value)):
            return value
    except ValueError:
        pass
    return None


def inventory():
    requirements = Path(__file__).with_name("native-requirements.txt").read_bytes()
    selected = []
    for line in requirements.decode("utf8").splitlines():
        if not line or line.startswith("#"):
            continue
        match = re.fullmatch(r"([A-Za-z0-9][A-Za-z0-9._-]*)==([A-Za-z0-9][A-Za-z0-9._+!-]*)", line)
        if not match:
            raise ValueError("HUMMINGBOT_DEPENDENCY_PIN_FORMAT")
        selected.append(match.groups())
    packages, unknown = [], []
    prefix = Path(sys.prefix).resolve(strict=True)
    for name, version in selected:
        dist = metadata.distribution(name)
        if dist.version != version:
            raise ValueError("HUMMINGBOT_DEPENDENCY_VERSION_MISMATCH")
        md = dist.metadata
        expression = md.get("License-Expression")
        classifiers = [v for v in md.get_all("Classifier", []) if v.startswith("License ::")]
        license_field = md.get("License")
        if not license_field or license_field.strip().upper() in ("UNKNOWN", "NONE", "N/A"):
            license_field = None
        # Some wheels place tens of kilobytes of their full license collection in
        # the legacy field. Retain its identity and reference, not partial terms.
        license_metadata = None if license_field is None else {
            "text": license_field if len(license_field) <= 2000 else None,
            "bytes": len(license_field.encode()), "sha256": sha256(license_field.encode()),
            "fullTextInDistributionMetadata": len(license_field) > 2000,
        }
        files = []
        metadata_sha256 = None
        for item in dist.files or []:
            relative = str(item).replace("\\", "/")
            if relative.startswith("/") or ".." in relative.split("/") or len(relative) > 300:
                continue
            path = Path(dist.locate_file(item)).resolve(strict=True)
            if prefix not in path.parents or not path.is_file() or path.stat().st_size > 1_000_000:
                continue
            if relative.endswith(".dist-info/METADATA"):
                metadata_sha256 = sha256(path.read_bytes())
            basename = Path(relative).name.lower()
            if re.match(r"^(?:licen[cs]e|copying|notice|copyright)(?:[._-]|$)", basename):
                content = path.read_bytes()
                files.append({"distributionRelativePath": relative, "bytes": len(content), "sha256": sha256(content)})
        links = []
        for field in md.get_all("Project-URL", []):
            label, separator, url = field.partition(",")
            safe = safe_public_url(url.strip()) if separator else None
            if safe and len(label) <= 80:
                links.append({"relation": label.strip(), "url": safe})
        home = safe_public_url(md.get("Home-page", ""))
        if home and not any(link["url"] == home for link in links):
            links.append({"relation": "Home-page", "url": home})
        declared = bool(expression or license_field or classifiers)
        distribution = md.get("Name", name)
        if not declared:
            unknown.append({"distribution": distribution, "version": version,
                            "reason": "NO_LICENSE_DECLARATION_IN_INSTALLED_METADATA",
                            "licenseFilesRetainedByHash": len(files)})
        packages.append({"distribution": distribution, "version": version,
                         "licenseMetadataStatus": "DECLARED" if declared else "UNKNOWN",
                         "licenseExpression": expression, "legacyLicenseField": license_metadata,
                         "licenseClassifiers": classifiers, "licenseFiles": sorted(files, key=lambda x: x["distributionRelativePath"]),
                         "installedMetadataSha256": metadata_sha256,
                         "packageVersionReference": "https://pypi.org/project/" + name + "/" + version + "/",
                         "projectReferences": links})
    packages.sort(key=lambda x: x["distribution"].lower())
    return {"schemaVersion": "aftercheck.hummingbot-native-dependencies.v1",
            "scope": "Observed metadata and license-file identities for the optional native Python environment; no redistribution or compliance determination",
            "requirements": {"file": "examples/hummingbot/native-requirements.txt", "sha256": sha256(requirements)},
            "python": platform.python_version(), "platform": {"system": platform.system(), "machine": platform.machine()},
            "upstream": {"repository": "https://github.com/hummingbot/hummingbot", "revision": "1fe83f7e78c380e5a6057d7eeac1e9abeabd8578",
                         "license": "Apache-2.0", "licenseReference": "https://github.com/hummingbot/hummingbot/blob/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578/LICENSE"},
            "packageCount": len(packages), "unknownLicenseMetadataCount": len(unknown),
            "unknownLicenseMetadata": sorted(unknown, key=lambda x: x["distribution"].lower()), "packages": packages}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    result = inventory()
    text = json.dumps(result, indent=2, ensure_ascii=True) + "\n"
    if len(text.encode()) > 1_000_000 or re.search(r"/(?:workspace|home|tmp|Users)/", text):
        raise ValueError("HUMMINGBOT_DEPENDENCY_PUBLICATION_BOUNDARY")
    destination = Path(args.output)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(text)
    print(json.dumps({"packages": result["packageCount"], "unknownLicenseMetadata": result["unknownLicenseMetadataCount"]}))


if __name__ == "__main__":
    main()
