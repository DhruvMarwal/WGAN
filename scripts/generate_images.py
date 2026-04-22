"""
generate_images.py
==================
Run this script AFTER training the WGAN (wgan_training.ipynb on Kaggle).

It does two things:
  1. Exports N real images from CIFAR-10 as individual PNG files
  2. Uses the saved generator to produce N fake PNG images

Both sets are saved to the ../images/ folder so the frontend game can use them.

Usage (from the project root):
    pip install torch torchvision pillow
    python scripts/generate_images.py --model model/wgan_generator.pt --n 50

Requirements:
    - torch
    - torchvision
    - Pillow
"""

import os
import argparse
import torch
import torch.nn as nn
import torchvision
import torchvision.transforms as transforms
from PIL import Image
import numpy as np

# ── Match these to your training hyperparameters ──────────────
LATENT_DIM   = 128
IMG_SIZE     = 32
IMG_CHANNELS = 3
# ──────────────────────────────────────────────────────────────


# ════════════════════════════════════════════════════════════════
#  Generator — must match the architecture in wgan_training.ipynb
# ════════════════════════════════════════════════════════════════

class Generator(nn.Module):
    def __init__(self, latent_dim=LATENT_DIM):
        super().__init__()
        self.init_size = IMG_SIZE // 8  # 4
        self.fc = nn.Sequential(
            nn.Linear(latent_dim, 512 * self.init_size ** 2)
        )
        self.conv_blocks = nn.Sequential(
            nn.BatchNorm2d(512),

            nn.ConvTranspose2d(512, 256, 4, stride=2, padding=1),  # 4 → 8
            nn.BatchNorm2d(256),
            nn.ReLU(True),

            nn.ConvTranspose2d(256, 128, 4, stride=2, padding=1),  # 8 → 16
            nn.BatchNorm2d(128),
            nn.ReLU(True),

            nn.ConvTranspose2d(128, 64, 4, stride=2, padding=1),   # 16 → 32
            nn.BatchNorm2d(64),
            nn.ReLU(True),

            nn.Conv2d(64, IMG_CHANNELS, 3, stride=1, padding=1),   # 32 → 32
            nn.Tanh()
        )

    def forward(self, z):
        out = self.fc(z)
        out = out.view(out.size(0), 512, self.init_size, self.init_size)
        return self.conv_blocks(out)


# ════════════════════════════════════════════════════════════════
#  Helper — tensor → PIL image
# ════════════════════════════════════════════════════════════════

def tensor_to_pil(tensor, upscale=128):
    """
    Convert a single image tensor (C×H×W, range [-1,1]) to a PIL Image.
    Upscales from 32×32 to `upscale`×`upscale` using nearest-neighbour
    so the pixel art look is preserved (no blurring).
    """
    img = tensor.cpu().detach().numpy()     # C × H × W
    img = (img * 0.5 + 0.5).clip(0, 1)     # [-1,1] → [0,1]
    img = (img * 255).astype(np.uint8)
    img = img.transpose(1, 2, 0)            # C×H×W → H×W×C
    pil = Image.fromarray(img, mode='RGB')
    if upscale and upscale != IMG_SIZE:
        pil = pil.resize((upscale, upscale), Image.NEAREST)
    return pil


# ════════════════════════════════════════════════════════════════
#  Export real CIFAR-10 images
# ════════════════════════════════════════════════════════════════

def export_real_images(out_dir, n=50, upscale=128):
    """
    Download CIFAR-10 (first time only) and save `n` random real images
    as PNG files in `out_dir`.

    Note: We do NOT use class labels — images are just saved as
    real_0.png, real_1.png, etc.
    """
    os.makedirs(out_dir, exist_ok=True)

    # No normalisation here — we want raw [0,1] pixels
    transform = transforms.Compose([
        transforms.ToTensor(),   # [0,255] → [0,1]
    ])

    print("Downloading CIFAR-10 (only on first run)...")
    dataset = torchvision.datasets.CIFAR10(
        root="./data", train=True, download=True, transform=transform
    )

    # Pick n random indices
    indices = torch.randperm(len(dataset))[:n].tolist()

    print(f"Saving {n} real images to {out_dir}/")
    for i, idx in enumerate(indices):
        img_tensor, _ = dataset[idx]    # ignore class label
        img = img_tensor.cpu().numpy()  # C×H×W, [0,1]
        img = (img * 255).astype(np.uint8).transpose(1, 2, 0)  # H×W×C
        pil = Image.fromarray(img, mode='RGB')
        if upscale != IMG_SIZE:
            pil = pil.resize((upscale, upscale), Image.NEAREST)
        path = os.path.join(out_dir, f"real_{i}.png")
        pil.save(path)

    print(f" {n} real images saved.")


# ════════════════════════════════════════════════════════════════
#  Generate fake images using the trained WGAN
# ════════════════════════════════════════════════════════════════

def generate_fake_images(model_path, out_dir, n=50, upscale=128):
    """
    Load the saved generator weights and generate `n` fake images,
    saving them as fake_0.png, fake_1.png, etc. in `out_dir`.
    """
    os.makedirs(out_dir, exist_ok=True)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Using device: {device}")

    # Build generator and load weights
    G = Generator(latent_dim=LATENT_DIM).to(device)
    G.load_state_dict(
        torch.load(model_path, map_location=device, weights_only=True)
    )
    G.eval()
    print(f"Generator loaded from {model_path}")

    print(f"Generating {n} fake images → {out_dir}/")
    batch_size = 64
    saved = 0

    with torch.no_grad():
        while saved < n:
            current_batch = min(batch_size, n - saved)
            z = torch.randn(current_batch, LATENT_DIM, device=device)
            fakes = G(z)  # (B, 3, 32, 32)

            for j in range(current_batch):
                pil = tensor_to_pil(fakes[j], upscale=upscale)
                path = os.path.join(out_dir, f"fake_{saved}.png")
                pil.save(path)
                saved += 1

    print(f" {n} fake images saved.")


# ════════════════════════════════════════════════════════════════
#  Main
# ════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="Generate real + fake images for the WGAN detection game."
    )
    parser.add_argument(
        "--model", type=str, default="model/wgan_generator.pt",
        help="Path to saved generator weights (.pt file)"
    )
    parser.add_argument(
        "--n", type=int, default=50,
        help="Number of real AND fake images to generate (default: 50 each)"
    )
    parser.add_argument(
        "--upscale", type=int, default=128,
        help="Display size in pixels (default: 128). Original is 32×32."
    )
    parser.add_argument(
        "--real_dir", type=str, default="images/real",
        help="Output folder for real images"
    )
    parser.add_argument(
        "--fake_dir", type=str, default="images/fake",
        help="Output folder for fake images"
    )
    args = parser.parse_args()

    print("\n=== Real vs Fake Image Generator ===\n")

    # Step 1: Export real images
    print("── Step 1: Export real CIFAR-10 images ──")
    export_real_images(args.real_dir, n=args.n, upscale=args.upscale)

    print()

    # Step 2: Generate fake images
    print("── Step 2: Generate WGAN fake images ──")
    if not os.path.exists(args.model):
        print(f" Model not found at: {args.model}")
        print("   Please copy wgan_generator.pt from Kaggle output into the model/ folder.")
        return

    generate_fake_images(args.model, args.fake_dir, n=args.n, upscale=args.upscale)

    print("\n Done! You can now open frontend/index.html in your browser.")
    print(f"   Real images: {args.real_dir}/real_0.png ... real_{args.n-1}.png")
    print(f"   Fake images: {args.fake_dir}/fake_0.png ... fake_{args.n-1}.png")


if __name__ == "__main__":
    main()
