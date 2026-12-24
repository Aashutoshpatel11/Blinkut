package com.blinkut.inventory.web;

import com.blinkut.common.security.JwtUtil;
import com.blinkut.inventory.service.InventoryService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@ConditionalOnProperty(name = "blinkut.eval.enabled", havingValue = "true")
public class EvalSetupController {

    private final InventoryService inventoryService;
    private final JwtUtil jwtUtil;

    public EvalSetupController(InventoryService inventoryService, JwtUtil jwtUtil) {
        this.inventoryService = inventoryService;
        this.jwtUtil = jwtUtil;
    }

    @PostMapping("/api/eval/setup")
    public Map<String, Object> setup(@RequestBody EvalSetupRequest req) {
        inventoryService.seedStock(req.store_id(), req.product_id(), req.stock());

        int userCount = Math.max(1, req.users());
        List<Object> users = new ArrayList<>(userCount);
        for (int i = 1; i <= userCount; i++) {
            String userId = "eval-user-" + i;
            String token = jwtUtil.generateToken(userId, 3600);
            users.add(Map.of("id", userId, "token", token));
        }
        return Map.of("users", users);
    }

    public record EvalSetupRequest(String store_id, String product_id, int stock, int users) {}
}