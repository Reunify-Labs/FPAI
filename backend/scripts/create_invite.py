#!/usr/bin/env python3
"""
Generate one-time beta invite links and persist only token hashes in DynamoDB.
"""

import argparse
import hashlib
import json
import os
import secrets
import time
import uuid
from typing import Any, Dict, List

import boto3
from botocore.exceptions import ClientError


def hash_invite_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def normalize_base_url(raw: str) -> str:
    value = (raw or "").strip()
    if not value:
        raise ValueError("base URL is required (provide --base-url or NEXT_PUBLIC_SITE_URL).")
    return value.rstrip("/")


def build_invite_item(token: str, ttl_days: int, note: str) -> Dict[str, Any]:
    now_epoch = int(time.time())
    return {
        "invite_id": str(uuid.uuid4()),
        "token_hash": hash_invite_token(token),
        "status": "ACTIVE",
        "created_at_epoch": now_epoch,
        "expires_at_epoch": now_epoch + (ttl_days * 24 * 60 * 60),
        "redeemed_at_epoch": 0,
        "redeemed_by_uid": "",
        "issued_note": note or "",
    }


def write_invite(table, item: Dict[str, Any]) -> None:
    table.put_item(
        Item=item,
        ConditionExpression="attribute_not_exists(token_hash)",
    )


def create_invites(table_name: str, count: int, ttl_days: int, note: str) -> List[Dict[str, Any]]:
    dynamodb = boto3.resource("dynamodb")
    table = dynamodb.Table(table_name)

    generated: List[Dict[str, Any]] = []
    for _ in range(count):
        for _attempt in range(5):
            raw_token = secrets.token_urlsafe(32)
            item = build_invite_item(raw_token, ttl_days=ttl_days, note=note)
            try:
                write_invite(table, item)
                generated.append(
                    {
                        "invite_id": item["invite_id"],
                        "token_hash": item["token_hash"],
                        "expires_at_epoch": item["expires_at_epoch"],
                        "url_token": raw_token,
                        "issued_note": item["issued_note"],
                    }
                )
                break
            except ClientError as e:
                if e.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                    continue
                raise
        else:
            raise RuntimeError("Failed to generate unique invite token after multiple attempts.")

    return generated


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create one-time beta invite links.")
    parser.add_argument(
        "--base-url",
        default=os.getenv("NEXT_PUBLIC_SITE_URL", "").strip(),
        help="Public site URL (defaults to NEXT_PUBLIC_SITE_URL).",
    )
    parser.add_argument(
        "--invites-table",
        default=os.getenv("INVITES_TABLE", "").strip(),
        help="DynamoDB invites table name (defaults to INVITES_TABLE).",
    )
    parser.add_argument("--count", type=int, default=1, help="Number of invite links to create.")
    parser.add_argument("--ttl-days", type=int, default=14, help="Invite expiration window in days.")
    parser.add_argument("--note", default="", help="Optional issuance note stored with each invite.")
    parser.add_argument(
        "--output-format",
        choices=["plain", "csv", "json"],
        default="plain",
        help="Output format for generated links.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.count < 1:
        raise ValueError("--count must be at least 1.")
    if args.ttl_days < 1:
        raise ValueError("--ttl-days must be at least 1.")
    if not args.invites_table:
        raise ValueError("invites table is required (provide --invites-table or INVITES_TABLE).")

    base_url = normalize_base_url(args.base_url)
    invites = create_invites(
        table_name=args.invites_table,
        count=args.count,
        ttl_days=args.ttl_days,
        note=args.note,
    )

    rows = [
        {
            "invite_id": item["invite_id"],
            "token_hash": item["token_hash"],
            "expires_at_epoch": item["expires_at_epoch"],
            "issued_note": item["issued_note"],
            "url": f"{base_url}/app#invite={item['url_token']}",
        }
        for item in invites
    ]

    if args.output_format == "json":
        print(json.dumps(rows, indent=2))
        return 0

    if args.output_format == "csv":
        print("invite_id,expires_at_epoch,token_hash,issued_note,url")
        for row in rows:
            safe_note = str(row["issued_note"]).replace('"', '""')
            safe_url = str(row["url"]).replace('"', '""')
            print(
                f'{row["invite_id"]},{row["expires_at_epoch"]},{row["token_hash"]},"{safe_note}","{safe_url}"'
            )
        return 0

    print(f"Created {len(rows)} invite link(s):")
    for row in rows:
        print(row["url"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
