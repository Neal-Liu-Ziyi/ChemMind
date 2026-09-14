"""MolScribe inference preprocessing on the existing OpenCV/NumPy/Torch stack.

Matches the pinned MolScribe CropWhite(pad=5), then Albumentations 1.1.0
Resize/ToGray/Normalize/ToTensorV2 ordering for uint8 RGB inference images.
Training augmentation and keypoint transformation are intentionally unsupported.
"""
import cv2
import numpy as np
import torch

PROFILE = "molscribe-rgb-inference-v1"


def preprocess_rgb(image, input_size=384):
    if not isinstance(image, np.ndarray) or image.dtype != np.uint8:
        raise ValueError("Expected a uint8 RGB image")
    if image.ndim != 3 or image.shape[2] != 3 or min(image.shape[:2]) < 1:
        raise ValueError("Expected a nonempty H,W,3 image")
    if image.shape[0] * image.shape[1] > 16000000:
        raise ValueError("Image exceeds the pixel limit")
    if type(input_size) is not int or not 32 <= input_size <= 2048:
        raise ValueError("Invalid inference input size")
    ink = np.any(image != 255, axis=2)
    occupied_rows = np.flatnonzero(ink.any(axis=1))
    occupied_columns = np.flatnonzero(ink.any(axis=0))
    if occupied_rows.size:
        image = image[occupied_rows[0]:occupied_rows[-1]+1, occupied_columns[0]:occupied_columns[-1]+1]
    padded = cv2.copyMakeBorder(image, 5, 5, 5, 5, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    resized = cv2.resize(padded, (input_size, input_size), interpolation=cv2.INTER_LINEAR)
    gray = cv2.cvtColor(resized, cv2.COLOR_RGB2GRAY)
    rgb = cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB).astype(np.float32)
    rgb -= np.asarray([0.485, 0.456, 0.406], dtype=np.float32) * np.float32(255)
    rgb *= np.reciprocal(np.asarray([0.229, 0.224, 0.225], dtype=np.float32) * np.float32(255))
    return torch.from_numpy(np.ascontiguousarray(rgb.transpose(2, 0, 1)))


def get_transforms(input_size, augment=False, rotate=False, debug=False):
    if augment or debug:
        raise ValueError("Only inference preprocessing is supported")
    def transform(*, image, keypoints=()):
        if len(keypoints):
            raise ValueError("Inference input must not contain training keypoints")
        return {"image": preprocess_rgb(image, input_size), "keypoints": []}
    return transform
