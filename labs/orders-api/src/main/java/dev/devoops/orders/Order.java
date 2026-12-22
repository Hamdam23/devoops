package dev.devoops.orders;

import java.time.Instant;

public record Order(long id, String customer, String item, int quantity, Instant createdAt) {
}
