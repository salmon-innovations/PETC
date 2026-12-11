package com.petc.irds;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;

import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** Reads only the private evidence object belonging to the authenticated submission. */
@Component
public final class IrdsEvidenceLoader {
    private static final int MAX_IMAGE_BYTES = 16_777_215;
    private final S3Client s3;
    private final String bucket;

    public IrdsEvidenceLoader(S3Client s3, @Value("${petc.s3.bucket}") String bucket) {
        this.s3 = s3;
        this.bucket = bucket;
    }

    public byte[] load(String tenantId, String laneId, String testId, JsonNode evidence) throws IOException {
        if (evidence == null || !evidence.isObject()) {
            throw new IllegalArgumentException("Private IRDS evidence is required");
        }
        String photoId = text(evidence, "photoId");
        String suppliedKey = text(evidence, "s3Key");
        String expectedHash = text(evidence, "sha256");
        if (!safeSegment(tenantId) || !safeSegment(laneId) || !safeSegment(testId)
                || !safeSegment(photoId) || !expectedHash.matches("[0-9a-f]{64}")) {
            throw new IllegalArgumentException("Invalid private IRDS evidence metadata");
        }
        String expectedKey = "tenants/%s/lanes/%s/tests/%s/%s.jpg"
                .formatted(tenantId, laneId, testId, photoId);
        if (!expectedKey.equals(suppliedKey)) {
            throw new IllegalArgumentException("Private IRDS evidence key does not belong to this submission");
        }

        try (var input = s3.getObject(GetObjectRequest.builder().bucket(bucket).key(expectedKey).build())) {
            byte[] image = input.readNBytes(MAX_IMAGE_BYTES + 1);
            if (image.length < 4 || image.length > MAX_IMAGE_BYTES || !jpegEnvelope(image)) {
                throw new IllegalArgumentException("Private IRDS evidence is not a valid sized JPEG");
            }
            byte[] actualHash = sha256(image);
            byte[] suppliedHash = HexFormat.of().parseHex(expectedHash);
            if (!MessageDigest.isEqual(actualHash, suppliedHash)) {
                throw new IllegalArgumentException("Private IRDS evidence checksum mismatch");
            }
            return image;
        }
    }

    private static boolean safeSegment(String value) {
        return value != null && value.matches("[A-Za-z0-9_-]{1,64}");
    }

    private static String text(JsonNode node, String key) {
        JsonNode value = node.get(key);
        return value == null || !value.isTextual() ? "" : value.asText();
    }

    private static boolean jpegEnvelope(byte[] image) {
        return (image[0] & 255) == 255 && (image[1] & 255) == 216
                && (image[image.length - 2] & 255) == 255 && (image[image.length - 1] & 255) == 217;
    }

    private static byte[] sha256(byte[] image) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(image);
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException("SHA-256 is unavailable", unavailable);
        }
    }
}
