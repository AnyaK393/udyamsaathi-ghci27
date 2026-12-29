import hashlib
import hmac
import secrets


def password_digest(password: str, salt: bytes) -> str:
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1,
                         maxmem=64 * 1024 * 1024, dklen=32)
    return f"{salt.hex()}:{key.hex()}"


def hash_password(password: str) -> str:
    return password_digest(password, secrets.token_bytes(16))


def valid_password(password: str, encoded: str) -> bool:
    salt, _, _ = encoded.partition(":")
    return hmac.compare_digest(password_digest(password, bytes.fromhex(salt)), encoded)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
