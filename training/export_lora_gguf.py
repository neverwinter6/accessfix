"""Reload a trained adapter and export it (or a merged model) as GGUF for Ollama."""

import argparse
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(ROOT / "outputs" / "hf-cache"))

import unsloth  # noqa: E402
import torch  # noqa: E402
from unsloth import FastLanguageModel  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lora", default=str(ROOT / "outputs" / "accessfix-lora"))
    parser.add_argument("--output", default=str(ROOT / "models" / "accessfix-lora-gguf"))
    parser.add_argument("--mode", choices=["lora", "merged"], default="lora")
    parser.add_argument("--quantization", default=None)
    parser.add_argument("--offload", default="auto")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.quantization is None:
        args.quantization = "q8_0" if args.mode == "lora" else "q4_k_m"
    print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none")
    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.lora,
        max_seq_length=3072,
        load_in_4bit=False,
        offload_layers=args.offload,
    )
    FastLanguageModel.for_inference(model)
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    if args.mode == "lora":
        model.save_pretrained_gguf(str(output), tokenizer, save_method="lora", quantization_method=args.quantization)
    else:
        model.save_pretrained_gguf(str(output), tokenizer, quantization_method=args.quantization)
    print(f"GGUF export written to {output}")


if __name__ == "__main__":
    main()
