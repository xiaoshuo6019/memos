"""Exercise a fresh container using disposable local accounts and a private volume."""

import argparse
import http.client
import json
import secrets
import subprocess
import time
import urllib.error
import urllib.request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True)
    args = parser.parse_args()
    suffix = secrets.token_hex(6)
    container = "memos-social-smoke-" + suffix
    volume = "memos-social-smoke-data-" + suffix
    password = secrets.token_urlsafe(24)
    base = ""

    def docker(*arguments):
        return subprocess.check_output(["docker", *arguments], text=True).strip()

    def api(path, token=None, method="GET", body=None, status=200):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        request = urllib.request.Request(
            base + "/api/" + path,
            data=None if body is None else json.dumps(body).encode(),
            headers=headers,
            method=method,
        )
        try:
            response = urllib.request.urlopen(request, timeout=10)
        except urllib.error.HTTPError as error:
            if error.code != status:
                raise AssertionError(f"{method} {path}: expected {status}, got {error.code}") from None
            return None
        with response:
            if response.status != status:
                raise AssertionError(f"{method} {path}: expected {status}, got {response.status}")
            return json.load(response)

    def login(name):
        return api("auth/signin", method="POST", body={
            "passwordCredentials": {"username": name, "password": password},
        })["accessToken"]

    try:
        docker("run", "--detach", "--name", container, "--publish", "127.0.0.1::5230",
               "--env", "MEMOS_DATA=/var/opt/memos", "--env", "TZ=Asia/Shanghai",
               "--mount", f"type=volume,source={volume},target=/var/opt/memos", args.image)
        port = docker("port", container, "5230/tcp").split(":")[-1]
        base = "http://127.0.0.1:" + port
        for _ in range(90):
            try:
                with urllib.request.urlopen(base + "/healthz", timeout=2) as response:
                    if response.status == 200:
                        break
            except (urllib.error.URLError, OSError, http.client.HTTPException):
                time.sleep(1)
        else:
            raise AssertionError("Container did not become ready")
        with urllib.request.urlopen(base, timeout=10) as response:
            if b'id="root"' not in response.read():
                raise AssertionError("Frontend is missing")

        api("users", method="POST", body={"username": "smoke-owner", "password": password})
        owner = login("smoke-owner")
        for name in ["smoke-friend", "smoke-outsider"]:
            api("users", owner, "POST", {"username": name, "password": password})
        friend, outsider = login("smoke-friend"), login("smoke-outsider")
        api("social/moments", status=401)
        api("social/moments", owner, "POST", {"id": "smoke-moment-01", "content": "Friends only"})
        assert api("social/moments", friend) == []
        api("social/friends", owner, "POST", {"username": "smoke-friend"})
        owner_id = api("social/friends", friend)[0]["id"]
        friend_id = api("social/friends", owner)[0]["id"]
        api(f"social/friends/{friend_id}/accept", owner, "POST", status=404)
        api(f"social/friends/{owner_id}/accept", friend, "POST")
        assert api("social/moments", friend)[0]["content"] == "Friends only"
        api(f"social/chats/{friend_id}", owner, "POST", {"id": "smoke-message-01", "content": "Private hello"})
        assert api(f"social/chats/{owner_id}", friend)[0]["content"] == "Private hello"
        api(f"social/chats/{owner_id}", outsider, status=404)
        assert api("social/moments", outsider) == []
        assert api("social/moments?start=1&end=2", friend) == []
        api("social/moments?start=2&end=1", friend, status=400)
        api(f"social/friends/{owner_id}", friend, "DELETE")
        assert api("social/moments", friend) == []
        api(f"social/chats/{owner_id}", friend, status=404)
        print("PASS: image starts, frontend loads, friend consent, private messages, outsider isolation, date filtering and revocation")
    except Exception:
        subprocess.run(["docker", "logs", "--tail", "40", container], check=False)
        raise
    finally:
        subprocess.run(["docker", "rm", "--force", container], check=False, stdout=subprocess.DEVNULL)
        subprocess.run(["docker", "volume", "rm", volume], check=False, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
