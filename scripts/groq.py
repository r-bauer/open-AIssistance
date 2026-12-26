"""Ubuntu launcher for the local Tauri build. Use the Ubuntu login keyring and a private pipe."""
import http.client
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src-tauri/target/debug/open-aissistance"
MODEL = "openai/gpt-oss-20b"


def dialog(kind, text, *options):
    return subprocess.run(
        ["zenity", kind, "--title=open-AIssistance · Groq Cloud",
         "--width=430", "--text=" + text, *options],
        stdout=subprocess.PIPE, text=True, check=False,
    )


def validate(key):
    if not key.isascii() or not key.isprintable() or " " in key:
        return "Confira a chave e remova espaços ou quebras de linha."
    connection = http.client.HTTPSConnection("api.groq.com", timeout=12)
    try:
        connection.request("GET", "/openai/v1/models",
                           headers={"Authorization": "Bearer " + key})
        response = connection.getresponse()
        if response.status == 401:
            return "O Groq recusou a chave. Confira se ela está correta e ativa."
        if response.status != 200:
            return f"O Groq retornou HTTP {response.status}. Tente novamente mais tarde."
        models = json.load(response)["data"]
        if not any(item["id"] == MODEL for item in models):
            return f"O Groq não listou o modelo {MODEL} para esta conta."
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError):
        return "Não foi possível consultar o Groq. Verifique a conexão e tente novamente."
    finally:
        connection.close()


ATTRS = ["application", "dev.openaissistance.app", "service", "groq"]


def keyring(action, key=None):
    args = ["/usr/bin/secret-tool", action]
    if action == "store":
        args.append("--label=open-AIssistance · Groq")
    try:
        result = subprocess.run(args + ATTRS, input=key, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=60, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout.strip() if result.returncode == 0 else None


def main():
    if sys.argv[1:] == ["--forget"]:
        if keyring("clear") is None:
            dialog("--error", "Não foi possível remover a chave. Verifique o chaveiro do Ubuntu.")
            return 1
        return 0
    if not os.access(APP, os.X_OK):
        dialog("--error", "Compile a versão de desenvolvimento do aplicativo primeiro.")
        return 1
    key = os.environ.pop("GROQ_API_KEY", "").strip() or keyring("lookup")
    while True:
        entered = not key
        if entered:
            entry = dialog("--entry", "Cole sua chave do Groq. Depois de validar, você poderá "
                           "guardá-la no chaveiro do Ubuntu.\nhttps://console.groq.com/keys",
                           "--hide-text", "--ok-label=Conectar", "--cancel-label=Cancelar")
            if entry.returncode:
                return 0
            key = entry.stdout.strip()
            if not key:
                continue
        error = validate(key)
        if not error:
            if entered and dialog("--question", "Guardar a chave no chaveiro do Ubuntu para "
                                  "as próximas sessões?", "--ok-label=Guardar",
                                  "--cancel-label=Só nesta sessão").returncode == 0:
                if keyring("store", key) is None:
                    dialog("--warning", "O chaveiro está indisponível. A chave será usada só nesta sessão.")
            return subprocess.run([APP, "--groq-stdin"], input=key, text=True, check=False).returncode
        if dialog("--question", error, "--ok-label=Informar outra chave",
                  "--cancel-label=Cancelar").returncode:
            return 1
        key = ""


if __name__ == "__main__":
    raise SystemExit(main())
