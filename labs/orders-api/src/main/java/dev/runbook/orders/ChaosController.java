package dev.runbook.orders;

import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Breaks things on purpose, so that you have something to see in dashboards and alerts.
 * It exists only when the "chaos" profile is active. Never turn that on in production.
 */
@RestController
@Profile("chaos")
public class ChaosController {

    @GetMapping("/chaos/error")
    void error() {
        throw new IllegalStateException("chaos: this request fails on purpose");
    }

    @GetMapping("/chaos/slow")
    Map<String, Long> slow(@RequestParam(defaultValue = "2000") long ms) throws InterruptedException {
        long capped = Math.min(ms, 30_000);
        Thread.sleep(capped);
        return Map.of("sleptMs", capped);
    }
}
