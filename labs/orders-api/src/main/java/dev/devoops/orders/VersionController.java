package dev.devoops.orders;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Shows which version and which host answered. You use it to watch rollouts and load balancing. */
@RestController
public class VersionController {

    private final Map<String, String> info;

    public VersionController(@Value("${app.version}") String version) throws UnknownHostException {
        this.info = Map.of("version", version, "host", InetAddress.getLocalHost().getHostName());
    }

    @GetMapping("/api/version")
    Map<String, String> version() {
        return info;
    }
}
