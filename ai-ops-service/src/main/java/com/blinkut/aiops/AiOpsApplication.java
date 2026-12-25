package com.blinkut.aiops;

import com.blinkut.common.web.CorrelationIdFilter;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class AiOpsApplication {

	public static void main(String[] args) {
		SpringApplication.run(AiOpsApplication.class, args);
	}

	@Bean
	public CorrelationIdFilter correlationIdFilter() {
		return new CorrelationIdFilter();
	}
}