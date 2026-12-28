"""
Edu Path - Check Files.
A small window that checks whether every project file was extracted completely: each file must exist and match
the size and SHA-256 fingerprint recorded when the project was shared (manifest.json, built in by build.py).
Put "check file.exe" in the project folder (next to frontend/, backend/, database/) and double-click it.
"""
import hashlib
import json
import os
import sys
import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, ttk


def resource(name):
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return base / name


def default_folder():
    # the exe's own folder (the project folder); when run as a script: the project root
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[2]


MANIFEST = json.loads(resource("manifest.json").read_text(encoding="utf-8"))
PRIVATE = [("backend/.env", "Private settings (Neon database + email). Not in the ZIP on purpose - get it privately from Zeeshan.")]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 16), b""):
            h.update(block)
    return h.hexdigest()


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Edu Path - Check Files")
        self.geometry("760x560")
        self.minsize(560, 420)
        self.configure(bg="#0b1018")
        self.folder = default_folder()

        style = ttk.Style(self)
        style.theme_use("clam")
        style.configure("TFrame", background="#0b1018")
        style.configure("Card.TFrame", background="#1c2534")
        style.configure("TLabel", background="#0b1018", foreground="#e6ebf4", font=("Segoe UI", 10))
        style.configure("Title.TLabel", font=("Segoe UI Semibold", 18), foreground="#ffffff")
        style.configure("Muted.TLabel", foreground="#8794aa")
        style.configure("Big.TLabel", background="#1c2534", font=("Segoe UI Semibold", 13), foreground="#ffffff")
        style.configure("Accent.TButton", font=("Segoe UI Semibold", 11), padding=(18, 8), background="#ffaa35", foreground="#1a1205")
        style.map("Accent.TButton", background=[("active", "#f2840f"), ("disabled", "#5b6475")])
        style.configure("TButton", font=("Segoe UI", 10), padding=(12, 6))
        style.configure("Horizontal.TProgressbar", troughcolor="#1c2534", background="#a879ff", bordercolor="#1c2534")
        style.configure("Treeview", background="#151d2b", fieldbackground="#151d2b", foreground="#e6ebf4", rowheight=24, borderwidth=0)
        style.configure("Treeview.Heading", background="#232d3f", foreground="#ffffff", font=("Segoe UI Semibold", 10))

        root = ttk.Frame(self, padding=18)
        root.pack(fill="both", expand=True)
        ttk.Label(root, text="Edu Path AI - Check Files", style="Title.TLabel").pack(anchor="w")
        ttk.Label(root, text=f"Checks that all {len(MANIFEST['files'])} project files were extracted completely and are not damaged.",
                  style="Muted.TLabel").pack(anchor="w", pady=(2, 12))

        row = ttk.Frame(root)
        row.pack(fill="x")
        self.folder_var = tk.StringVar(value=str(self.folder))
        ttk.Label(row, text="Project folder:").pack(side="left")
        ttk.Label(row, textvariable=self.folder_var, style="Muted.TLabel").pack(side="left", padx=8, fill="x", expand=True)
        ttk.Button(row, text="Choose folder...", command=self.choose).pack(side="right")

        actions = ttk.Frame(root)
        actions.pack(fill="x", pady=12)
        self.btn = ttk.Button(actions, text="Check files", style="Accent.TButton", command=self.start)
        self.btn.pack(side="left")
        self.progress = ttk.Progressbar(actions, mode="determinate", maximum=len(MANIFEST["files"]))
        self.progress.pack(side="left", fill="x", expand=True, padx=12)

        card = ttk.Frame(root, style="Card.TFrame", padding=12)
        card.pack(fill="x")
        self.summary = tk.StringVar(value="Press \"Check files\" to start.")
        ttk.Label(card, textvariable=self.summary, style="Big.TLabel", wraplength=680, justify="left").pack(anchor="w")

        self.tree = ttk.Treeview(root, columns=("status", "file", "note"), show="headings", height=12)
        for col, title, width in (("status", "Status", 110), ("file", "File", 330), ("note", "What to do", 280)):
            self.tree.heading(col, text=title)
            self.tree.column(col, width=width, anchor="w")
        self.tree.tag_configure("bad", foreground="#ff8a8a")
        self.tree.tag_configure("warn", foreground="#ffcf8a")
        self.tree.tag_configure("ok", foreground="#36d6aa")
        self.tree.pack(fill="both", expand=True, pady=(12, 0))
        ttk.Label(root, text=f"File list made on {MANIFEST['made']}.", style="Muted.TLabel").pack(anchor="w", pady=(8, 0))

    def choose(self):
        d = filedialog.askdirectory(initialdir=str(self.folder), title="Choose the Edu Path project folder")
        if d:
            self.folder = Path(d)
            self.folder_var.set(d)

    def start(self):
        self.btn.state(["disabled"])
        self.tree.delete(*self.tree.get_children())
        self.progress["value"] = 0
        self.summary.set("Checking...")
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        ok, missing, damaged = 0, [], []
        for i, (rel, info) in enumerate(MANIFEST["files"].items(), 1):
            p = self.folder / rel
            if not p.is_file():
                missing.append(rel)
            elif p.stat().st_size != info["size"] or sha256(p) != info["sha256"]:
                damaged.append(rel)
            else:
                ok += 1
            if i % 10 == 0 or i == len(MANIFEST["files"]):
                self.after(0, self.progress.configure, {"value": i})
        private = [(rel, note) for rel, note in PRIVATE if not (self.folder / rel).is_file()]
        self.after(0, self.done, ok, missing, damaged, private)

    def done(self, ok, missing, damaged, private):
        for rel in missing:
            self.tree.insert("", "end", values=("Missing", rel, "Extract the ZIP again (all files)"), tags=("bad",))
        for rel in damaged:
            self.tree.insert("", "end", values=("Damaged", rel, "File is incomplete or different - extract again"), tags=("bad",))
        for rel, note in private:
            self.tree.insert("", "end", values=("Needed", rel, note), tags=("warn",))
        total = len(MANIFEST["files"])
        if not missing and not damaged:
            msg = f"All {total} files are complete and correct."
            if private:
                msg += "  Only the private settings file backend/.env is still needed to run the website."
            self.tree.insert("", 0, values=("OK", f"{ok} files", "Everything was extracted completely"), tags=("ok",))
        else:
            msg = f"{ok} of {total} files are fine - {len(missing)} missing, {len(damaged)} damaged. Extract the ZIP again."
        self.summary.set(msg)
        self.btn.state(["!disabled"])


if __name__ == "__main__":
    App().mainloop()
