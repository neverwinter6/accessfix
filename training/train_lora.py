"""Fine-tune Qwen3.5 on AccessFix edits with a small LoRA adapter.

Run this with the Python environment that already has Unsloth installed, for example:
    training/.venv/Scripts/python training/train_lora.py
or the Unsloth Studio interpreter. The defaults fit an 8 GB NVIDIA GPU.
"""

import argparse
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(ROOT / "outputs" / "hf-cache"))
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("UNSLOTH_COMPILE_DISABLE", "1")

import unsloth  # noqa: E402  (must be imported before transformers)
import torch  # noqa: E402
from datasets import load_dataset  # noqa: E402
from trl import SFTConfig, SFTTrainer  # noqa: E402
from unsloth import FastVisionModel  # noqa: E402
from unsloth.trainer import UnslothVisionDataCollator  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="unsloth/Qwen3.5-2B")
    parser.add_argument("--train", default=str(ROOT / "data" / "train.jsonl"))
    parser.add_argument("--output", default=str(ROOT / "outputs" / "accessfix-lora"))
    parser.add_argument("--max-length", type=int, default=4096)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accum", type=int, default=4)
    parser.add_argument("--epochs", type=float, default=3.0)
    parser.add_argument("--max-steps", type=int, default=-1)
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--rank", type=int, default=16)
    parser.add_argument("--seed", type=int, default=3407)
    parser.add_argument("--vision-layers", action="store_true", help="Also train LoRA adapters in the vision encoder.")
    parser.add_argument("--load-in-4bit", action="store_true", help="QLoRA; uses less VRAM, supported for dense models.")
    parser.add_argument("--no-response-only", dest="response_only", action="store_false")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    print(json.dumps(vars(args), indent=2))
    print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none")

    dataset = load_dataset("json", data_files={"train": args.train}, split="train")
    print(f"Training examples: {len(dataset)}")

    model, processor = FastVisionModel.from_pretrained(
        model_name=args.model,
        max_seq_length=args.max_length,
        load_in_4bit=args.load_in_4bit,
        use_gradient_checkpointing="unsloth",
    )
    model = FastVisionModel.get_peft_model(
        model,
        finetune_vision_layers=args.vision_layers,
        finetune_language_layers=True,
        finetune_attention_modules=True,
        finetune_mlp_modules=True,
        r=args.rank,
        lora_alpha=args.rank,
        lora_dropout=0,
        bias="none",
        random_state=args.seed,
        use_rslora=False,
    )

    collator = UnslothVisionDataCollator(
        model,
        processor,
        max_seq_length=args.max_length,
        train_on_responses_only=args.response_only,
        instruction_part="<|im_start|>user\n",
        response_part="<|im_start|>assistant\n",
    )

    FastVisionModel.for_training(model)
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    trainer = SFTTrainer(
        model=model,
        processing_class=processor,
        data_collator=collator,
        train_dataset=dataset,
        args=SFTConfig(
            per_device_train_batch_size=args.batch_size,
            gradient_accumulation_steps=args.grad_accum,
            warmup_steps=5,
            num_train_epochs=args.epochs,
            max_steps=args.max_steps,
            learning_rate=args.learning_rate,
            logging_steps=1,
            optim="adamw_8bit",
            weight_decay=0.001,
            lr_scheduler_type="linear",
            seed=args.seed,
            output_dir=str(output),
            report_to="none",
            remove_unused_columns=False,
            dataset_text_field="",
            dataset_kwargs={"skip_prepare_dataset": True},
            max_length=args.max_length,
            save_strategy="no",
        ),
    )

    stats = trainer.train()
    model.save_pretrained(str(output))
    processor.save_pretrained(str(output))
    metrics = dict(stats.metrics)
    (output / "training_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
